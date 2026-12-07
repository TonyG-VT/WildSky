# Engine proof 5: frame time in the busiest scene — results

The proof-frametime job (job 5 of the demo design), 2026-12-06 11:10 PM to 2026-12-07, on this Mac (Apple M5 Max,
40-core GPU, mains power, high-power mode; the main display a 60 Hz ultrawide at pixel ratio 2). The marks were set
first: `PASS-MARKS.md` (commit 1d9d267, 11:10 PM). Every run's raw files are in `out/runs/` (not in git: about
30 MB a run; copies in `~/ai-runs/aetherwild-demo/run/proof-frametime/`); `report.mjs` turns a run folder into the
tables below (`summary.md`, `summary.json`).

## In short

- **Chrome: pass.** The busiest scene (21 characters on screen, every built world piece, 843,555 stand-in grass blades,
  four cascades of sun shadow, 4x edge smoothing, bloom, drawn at 3200 x 1800) held a steady 60 frames a second in
  Google Chrome 158 for 30 minutes with three other tabs open, and in all six measured windows after it: **100% of
  frames under 17 ms** (the gate is 95% under 17 ms and 99% under 20 ms), nobody ever off screen, no gap, no error,
  no lost graphics device. That is the headless pass (`chrome-2-headless`), run at load averages up to 49 from the
  other jobs on this Mac.
- **The headed Chrome window said the same, read the right way.** The first, headed run (`chrome-1`) also drew every
  frame on its display refresh for its 30-minute soak and six windows (99.97% to 100%; three single hitches in
  129,540 frames, at loads up to 71). But the marks' raw test reads only 80-91% "under 17 ms" there, because Chrome's
  own frame timestamps wobble by up to about 1.5 ms in a window on this Mac's screen: **an empty page with nothing on
  it scores 94%** in the same window. So on a real screen the gate's test must count frames in whole display refreshes
  (or run headless, where the timestamps are exact); see "Measuring" below. That run's page was loaded again by
  something outside it at 12:28 AM, after its measured windows (someone was using this Mac's mouse three minutes later), so
  its own last GPU windows are missing.
- **Safari:** see the Safari section (filled in when its run finished).
- **The lowest tier's GPU time** (drawn at exactly 1280 x 720, upscaled): **2.29 ms a frame** median (p95 2.56) by
  WebGPU's own timer at 60 frames a second, 4.01 ms (p95 4.43) as macOS counts Chrome's whole graphics process
  (compositing the window included); **1.11 ms** (process 1.63) when the chip runs flat out. The top tier: 4.52 ms
  median (p95 8.85) at 60 frames a second, 6.23 ms for the process, **2.1 ms** flat out. The 60-a-second numbers are
  higher than the flat-out ones because the chip slows its own clock when it has time to spare (playcanvas-web,
  pitfall 16), so the flat-out numbers are the real price: the top tier uses about an eighth of a 16.7 ms frame.

## The marks

| Mark | Result | Evidence |
|---|---|---|
| F1 Chrome, 60 frames a second | **Pass** (headless: 100% under 17 ms in W1-W3 and U1-U3). Headed: every frame on its refresh (99.97-100%), but the raw "under 17 ms" test reads 80-91%, a measure an empty page fails too (94%) | `out/runs/chrome-2-headless/summary.md`, `out/runs/chrome-1/summary.md`, `out/runs/diag/` |
| F2 Safari, 60 frames a second | see the Safari section | `out/runs/safari-*` |
| F3 WebGPU | **Pass**: every run drew on WebGPU (Chrome: "apple metal-3"; Safari and WebKit: "apple"), `device.isWebGPU` true | each run's `header.jsonl` |
| F4 Everyone on screen | **Pass**: all 21 characters inside the picture at every one-second check of every window, in every run | the windows' `on_screen` |
| F5 Thirty minutes without a break | **Pass** in `chrome-2-headless`: 1,800 s of soak, 0 gaps over 1 s, 0 page errors, 0 lost devices, 0 visibility changes. `chrome-1` passed its 30 minutes too, then its page was loaded again after the windows (a fail for that run) | `summary.json` → `f5` |
| F6 Lowest tier's GPU time (recorded) | 2.29 ms median, 2.56 p95 (WebGPU timer, 60 a second); 4.01 / 4.43 (macOS, Chrome's graphics process); 1.11 ms flat out | `chrome-2-headless` G-lowest; `price-1` |
| F7 Memory (recorded) | Chrome: the page's process 2.45 GB at the end (peak 2.51 GB); the graphics process 3.15-3.36 GB (peak 3.73-4.00 GB) | `summary.json` → `memory` |

## What ran

- **The scene** (`page/scene.js`): Highwind Haven's roost plaza, every built piece at its M1 place node (the island
  ground with paths, deck and wall; the roost frame and ten perches; the chalk board; Plum's bakery with the trellis;
  the barrel; the dock; the islet; the four far islands), the day sky (`aw-env-sky`) as sky and light, its sun with
  four shadow cascades of 4096 pixels. Everyone in the demo: the Skywright walking loops round the plaza with four
  Gearlings following, Tassel at its shoulder, Rafi chalking, five Gearlings on the perches and one beside them, and
  Captain Gale, Mara, Plum, Orin, Bea and the three background people of the cast picture (a trader, an old woman, a
  teenage boy) playing idle and fidget clips. 403,065 character triangles, 193,603 world triangles, 467 mesh
  instances. Pictures: `~/ai-runs/aetherwild-demo/run/proof-frametime/pictures/`.
- **Stand-ins:** the eight grown-ups and background people are copies of the built Skywright and Rafi (82-joint
  skins), each loaded as its own file so its textures are its own, scaled to the cast picture's heights (1.50-1.72 m).
  The long grass is a stand-in ported from Riverheart's meadow (843,555 blades planted from the ground's own grass
  amounts; up to 413,138 drawn a frame at the top tier, 155,404 at the lowest). Textures over 2048 pixels were scaled
  to 2048 (`prep.mjs`; the built characters carry 8192-pixel maps the game won't ship). Not in the scene because none
  is built yet: the ferry, the windmill, houses, the clock tower, Bea's market, real eyes and rigged faces, the
  threads of light, the moving cloud sea, sound.
- **The stand-in look's settings.** Top tier: 3200 x 1800, 4x edge smoothing, Neutral tone mapping, bloom 0.02, sun
  shadows 4 cascades x 4096 (PCF 5x5) to 60 m, grass to 60 m. Lowest tier: exactly 1280 x 720 upscaled, no edge
  smoothing, no bloom, 1 cascade x 2048 (PCF 3x3) to 30 m, grass to 25 m. Neither is the game's tier yet (the
  quality-tiers piece decides those).
- **The run** (`page/main.js`): a warm-up, 30 minutes of play (the camera easing between four framings that all keep
  everyone in view), then three 60 s windows W1-W3 with the marks' 15 ms frame cap, three more U1-U3 drawing in every
  browser callback (on a 60 Hz screen that is still at most 60 a second), then 60 s windows with WebGPU's timer on at
  the top tier (G-top) and the lowest (G-lowest), and the lowest tier's frame times (W-lowest). Three other tabs (the
  kit harness's article, gallery and looping animation) stayed open in the same window throughout.
- **Who ran it and where:** this job, in Google Chrome 158.0.8127.108 as installed (through Playwright 1.64.1, a new
  empty profile, Chrome's own throttling left on), and in Safari 27.2 as installed (opened with `open -a Safari`; the
  page ran itself and sent its numbers to the job's server on 127.0.0.1:5405). GPU time outside the browser: macOS's
  count for the browser's graphics process (the kit's method, BOC-71: `macos/gpuproc.py`, 20 samples a second).

## Chrome

### The official pass: `chrome-2-headless` (12:32 AM to 1:12 AM)

| Window | frames | p50 / p95 / p99 / max ms | under 17 ms | under 20 ms | on time | GPU ms (process) median / p95 | CPU ms p95 |
|---|---|---|---|---|---|---|---|
| W1 (cap 15 ms) | 3601 | 16.67 / 16.67 / 16.67 / 16.67 | 100% | 100% | 100% | 4.27 / 7.86 | 2.38 |
| W2 | 3601 | 16.67 / 16.67 / 16.67 / 16.67 | 100% | 100% | 100% | 5.10 / 7.98 | 2.43 |
| W3 | 3601 | 16.67 / 16.67 / 16.67 / 16.67 | 100% | 100% | 100% | 4.85 / 7.60 | 2.49 |
| U1 (every callback) | 3601 | 16.67 / 16.67 / 16.67 / 16.67 | 100% | 100% | 100% | 4.93 / 7.57 | 2.43 |
| U2 | 3601 | 16.67 / 16.67 / 16.67 / 16.67 | 100% | 100% | 100% | 5.73 / 8.99 | 2.27 |
| U3 | 3601 | 16.67 / 16.67 / 16.67 / 16.67 | 100% | 100% | 100% | 5.82 / 9.20 | 2.28 |
| W-lowest | 3601 | 16.67 / 16.67 / 16.67 / 16.67 | 100% | 100% | 100% | 3.39 / 4.29 | 2.08 |

The 30-minute soak: 108,005 frames, every five minutes 100% under 17 ms, the longest frame 16.67 ms. Load average 49.6
at the start, median 9.2; the whole graphics chip was busy a median 46% of the time (other jobs' Blender renders among
them). Headless Chrome counts all four tabs as visible, so the article, gallery and looping animation kept drawing the
whole time: a heavier condition than tabs behind the front one.

GPU windows (WebGPU's own timer, and macOS's count for the graphics process):

| Window | tier | WebGPU timer median / p95 | graphics process median / p95 |
|---|---|---|---|
| G-top | 3200 x 1800, 4x, 4 x 4096 shadows | 4.52 / 8.85 ms | 6.23 / 9.21 ms |
| G-lowest | 1280 x 720, 1x, 1 x 2048 shadows | 2.29 / 2.56 ms | 4.01 / 4.43 ms |

### The headed run: `chrome-1` (11:49 PM to 12:28 AM)

A headed window on the main display, the page exactly 1600 x 900 CSS pixels at pixel ratio 2, all four tabs in one
window. Load average 17 to 71 (median 33) from other jobs; the chip busy a median 60%.

| Window | frames | p50 / p95 / p99 / max ms | under 17 ms | under 20 ms | on time (whole refreshes) | GPU ms (process) median / p95 |
|---|---|---|---|---|---|---|
| W1 (cap 15 ms) | 3598 | 16.67 / 17.58 / 17.64 / 49.69 | 81.18% | 99.97% | 99.97% | 4.49 / 7.59 |
| W2 | 3600 | 16.67 / 17.45 / 17.65 / 17.68 | 86.92% | 100% | 100% | 4.39 / 7.68 |
| W3 | 3600 | 16.67 / 17.34 / 17.60 / 17.67 | 90.53% | 100% | 100% | 4.87 / 8.12 |
| U1 (every callback) | 3593 | 16.67 / 17.54 / 17.66 / 133.34 | 84.86% | 99.97% | 99.97% | 4.03 / 7.08 |
| U2 | 3600 | 16.67 / 17.58 / 17.63 / 17.67 | 80.06% | 100% | 100% | 4.68 / 7.63 |
| U3 | 3600 | 16.67 / 17.31 / 17.60 / 17.68 | 89.56% | 100% | 100% | 4.13 / 6.40 |

The soak: 107,949 frames, 99.97-100% on time in every five minutes; one 213 ms frame in minute 28 (load 31). Its G-top
and G-lowest windows were lost: 14 s into G-lowest the page was loaded again from its own address (12:28:04 AM: the
same browser and graphics processes, so nothing crashed; at 12:31 AM someone was using this Mac's mouse). The page now
reports any reload and stops, and sends each window's numbers as it ends.

### Pricing, flat out: `price-1` (headless, frame-rate limits off, 1:14 AM)

What the picture costs the chip when it runs at full speed, the busiest framing held, each setting for 12 s after 6 s
to settle. Differences under about 0.5 ms are within the noise of such short readings (playcanvas-web's checks), so
read the totals more than the small differences.

| Setting | WebGPU timer median / p95 | graphics process median | frame median | CPU median |
|---|---|---|---|---|
| top tier | 2.10 / 2.75 ms | 2.54 ms | 2.83 ms | 2.69 ms |
| top, no grass | 1.97 / 2.49 | 2.24 | 2.38 | 2.25 |
| top, no shadows | 1.64 / 2.88 | 2.44 | 1.86 | 1.70 |
| top, no edge smoothing | 2.29 / 2.62 | 2.55 | 2.72 | 2.59 |
| top, no bloom | 2.23 / 2.42 | 2.54 | 2.73 | 2.60 |
| top, no characters | 1.77 / 2.03 | 1.94 | 2.01 | 1.34 |
| top, no world pieces | 1.77 / 2.03 | 1.96 | 1.99 | 1.86 |
| top again | 2.16 / 2.42 | 2.69 | 2.71 | 2.58 |
| lowest tier | 1.11 / 1.64 | 1.63 | 1.80 | 1.69 |
| lowest, no grass | 0.52 / 0.79 | 1.06 | 1.73 | 1.63 |

So, flat out, the whole busiest picture costs about 2.1 ms of the chip and 2.7 ms of the main processor: the
processor, not the chip, sets the flat-out rate here. The 21 characters cost about 0.35 ms of the chip and 1.35 ms of
the processor together (about 0.06 ms each, mostly their animation); a real cast with rigged faces will cost more of
both, with room to spare at 16.7 ms a frame.

## Safari

(filled in when the Safari run finished)

## Measuring: what this proof found about the method

- **Headed browsers' frame timestamps wobble on this Mac's screen.** With nothing to draw (`page/raf.html`), headed
  Chrome's `requestAnimationFrame` timestamps came 16.67 ms apart only most of the time, in early/late pairs (15.76
  then 17.57): 94% "under 17 ms" (`out/runs/diag/`). Safari's: 87%; Playwright's WebKit: 85-86%. Headless Chrome's are
  exact (100%). The frames themselves are on time (each pair adds up to two refreshes), so the gate's "95% of frames
  under 17 ms" can't be read straight from timestamps in a headed window here. Counting each interval in whole display
  refreshes (k = round(interval / refresh); on time when k = 1) keeps every missed refresh and drops the wobble.
- **The kit's 15 ms frame cap makes its own dropped frames when timestamps wobble.** A callback stamped 14.9 ms after
  the last drawn frame is skipped, and the next frame comes 31-33 ms later. In the two short trials, under load, that was
  2.5-10% of frames. On a 60 Hz screen the cap isn't needed; for 120 Hz screens a 12 ms threshold keeps both rates right
  (to try).
- **Playwright's WebKit can't stand in for Safari's frame rate at this size.** Headless, it handed this page exactly
  30 callbacks a second (every frame 33.34 ms, all on its own refresh) while its WebGPU timer showed about 5 ms of chip
  work a frame; a bare page there runs at 60 (`out/runs/trial-webkit-1/`). The real Safari app is the only Safari
  reading.
- **A test window on a Mac someone is using gets disturbed.** The headed Chrome page was loaded again mid-run, and
  Safari's first try stopped drawing when Safari's window went behind the user's own Chrome. Long measurements run
  headless where they can, and the Safari runner waits for a quiet screen first (no keyboard or mouse input and no
  app switch for 15 minutes).

## How to run it again

From the worktree's root, with `PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`:

1. `zsh engine-tests/frametime/setup.sh` (the library copies), then `node engine-tests/frametime/prep.mjs`.
2. Pictures: `node engine-tests/frametime/look.mjs` (all framings, at 1600 x 900 at 2x and 1920 x 1080).
3. Chrome: `node engine-tests/frametime/run-chrome.mjs --headless --name NAME` (add nothing for a headed window;
   `--price` for the flat-out pricing; `--engine webkit` for Playwright's WebKit).
4. Safari: `zsh engine-tests/frametime/safari-attempts.sh DEADLINE` (it waits for a quiet screen, then about 42 min).
5. `node engine-tests/frametime/report.mjs engine-tests/frametime/out/runs/NAME`.

The scene's stand-ins are in `page/scene.js` (`CAST`) and `page/grass.js`: swap in the real cast, grass and places as
they land and run it again.
