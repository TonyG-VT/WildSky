# kit/harness: how the lead runs the M1 harness

The harness measures every M1 build the same way, whatever its engine. It takes a build in, serves it over HTTPS with the same headers for every build, drives browsers at it with the probe (`probe.js`, which the build loads first), and checks what comes back against `kit/m1-roost.yaml` and `kit/m1-scoring.yaml`, which it reads at run time. `DESIGN.md` here is the design (its "Changes during build" section says where the code goes past it), and `kit/roost-core/` is the roost logic every build shares.

Every command below has run on the stand-in build (the mock build in `fixtures/mock-build/`, a test fixture), most recently overnight from 2026-11-05 to 2026-11-06, after the review fixes. Nothing has run on a team's build yet, and the kit's routes don't exist yet, so every run so far is a test run (see "What it can't do yet").

## Before anything (once)

```sh
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"   # Node 22
cd ~/Code/nerdy-games/aetherwild/kit/harness/node
npm ci                                  # the harness's own packages, from its lockfile
node bin/m1.mjs certs                   # the local HTTPS certificate (mkcert), kept in ~/ai-runs/harness/certs/
node bin/m1.mjs kit-data --check        # checks the kit: every number, id, route and asset; writes nothing
node bin/m1.mjs kit-data                # writes ~/ai-runs/harness/kit-data.json, which every run is served
node bin/m1.mjs gpu-method --probe      # decides once how GPU time is measured, for every build alike (see "What it can't do yet")
```

Every command below runs from `kit/harness/node` as `node bin/m1.mjs <command>`, written `m1 <command>` here. **H** means `~/ai-runs/harness/` (the `M1_HOME` environment variable moves it). Nothing the harness makes goes inside the repo.

Exit codes: 0 done; 1 an error (the message says what); 2 wrong usage (it prints the right usage); 3 the lead is needed (a run still void after its retries, a 5% rule rerun due, a browser that changed version, or a gate needing the lead).

Playwright's browsers are in `~/Library/Caches/ms-playwright`, and the installed Google Chrome is started with a fresh temporary profile for every run. Chrome's own sandbox stays on for every launch, the builder check's included: a Chrome that can't start sandboxed, or whose renderer or GPU processes run outside a sandbox, doesn't run at all. A run that Chrome draws in software (SwiftShader, or WebGL, WebGPU, compositing or raster unavailable) is void. The harness never uses anyone's own browser profile, and it never drives Safari.

## One command per job

Each build gets its own port, 9442 to 9449 (`--port`). The examples use build A on 9442.

### 1. Take a build in

```sh
m1 intake --root ~/Code/nerdy-games/.helpers/<team-clone> --rel engine-tests/<team>/<build-folder> --dest ~/ai-runs/harness/builds/A
```

It copies the build out of the team's clone without following links and with no size limit, compresses every file with Brotli where that makes it smaller, and writes `intake.json` (each file's size and SHA-256). Nothing in the team's clone is run. To look at a build by hand: `m1 serve --staged ~/ai-runs/harness/builds/A --port 9442`, then open `https://localhost:9442/`.

### 2. Run Chrome

```sh
m1 run check --build A --staged ~/ai-runs/harness/builds/A --port 9442 --sequence all
m1 run load-check --build A --staged ~/ai-runs/harness/builds/A --port 9442
m1 rotate --builds A=$HOME/ai-runs/harness/builds/A,B=$HOME/ai-runs/harness/builds/B --jobs download,warm,gpu --ports 9442-9443
m1 golden-job --build A --runs ~/ai-runs/harness/runs/A --out ~/ai-runs/harness/golden/A.json
m1 run golden --build A --staged ~/ai-runs/harness/builds/A --port 9442 --job-file ~/ai-runs/harness/golden/A.json
```

- `check --sequence all` runs every check sequence the harness knows, headless, one after another: 32 sequences, in Chrome, and five of them (the three device-loss runs and G10's response and baseline runs) in Playwright's WebKit as well; G1's first order also runs at the lowest tier. They feed G1, G2, G3, G6, G10, G12, G14, G15, K14 and the R7 to R9 check runs.
- `load-check` opens a visible Chrome window: the page source, a screencast up to first play, and the page's text (G9, G11, the first-play check).
- `rotate` runs the measured jobs of every build back to back, turning the order each round: `download` (both throttled speeds, three runs each), `warm` (the 30-minute soak with three other tabs open, then R7 and R9 three times) and `gpu` (GPU time over R9 at both tiers). One build's measured job alone is `m1 run warm` (or `gpu`, `download`) with the same flags as `check`.
- `golden-job` collects the golden cases and the roost logs the build's runs recorded; `run golden` has the build answer them in Chrome, WebKit and Firefox, and runs the same job through roost-core itself.
- Warm, gpu, download and load-check open a visible Chrome window, 1600 by 900 at pixel ratio 2, on the main display: leave the Mac alone until they end.
- Every run first waits until the Mac is idle (under 5% CPU and 10% GPU over 10 seconds, waiting up to 10 minutes; `--idle-cpu`, `--idle-gpu`, `--idle-window`, `--idle-wait`) and holds the machine lock (`H/machine.lock`), so two runs that use the machine never overlap.

### 3. Run Safari by hand

```sh
m1 safari --build A --staged ~/ai-runs/harness/builds/A --port 9442 --sequence warm-measure --safari-60fps off
```

It starts the build's server and the three other tabs' server, starts sampling memory, and prints six steps for you: stop every other local server (Blender's bridge included); open the window page it names and resize Safari's window until it says OK; set Auto-Play to "Allow All" for both addresses; remove the build address's website data; open the three tab addresses, then the build address it prints; leave the Mac alone until the terminal says done. `--safari-60fps on|off` records whether Safari's "Prefer Page Rendering Updates near 60fps" setting is on (on means the page is measured at 60 Hz).

- Safari's device-loss runs are the same command with `--sequence g6-loss-load`, `g6-loss-follow` or `g6-loss-chimes`.
- The reports at the ends of days 3 and 6, every team's build in turn: `m1 safari --builds A=…,B=… --ports 9442-9443 --sequence warm-measure --team-ports 9450-9457`. It refuses to start while anything listens on a team's ports.

### 4. Record the routes

```sh
m1 run capture --build A --staged ~/ai-runs/harness/builds/A --port 9442 --sequence all
```

R1 to R9 (R9 at both tiers) as 60 fps video, with the stills and crops the kit asks for, in headless Chrome stepped one frame at a time so nothing is dropped. R7 and R8 keep their captions and get the harness's own sound mix. `--sequence R1-vista` records one route.

### 5. Fill the report

```sh
m1 report --build A --runs ~/ai-runs/harness/runs/A --team-report <the team's m1-report.yaml> --write
```

It reads every run of build A (the latest good run of each kind counts), works out the measured numbers, and with `--write` fills the measured fields of the team's report. Without `--write` it only writes `H/reports/A/`. It never opens a browser.

### 6. Check the gates

The same `m1 report` judges every gate and prints one line per gate: `pass`, `fail` or `needs-lead`. The details are in `H/reports/A/gates.json` and `gates/<gate>.json` (each check, its numbers, and why it failed or needs you). When it exits 3:

- `reruns.json` lists any measured job the 5% rule wants run again: run it with `m1 rotate … --reruns ~/ai-runs/harness/reports/A/reruns.json` (Chrome) or `m1 safari` again (Safari), then `m1 report` again.
- G14's bot-stuck runs need the other builds' runs: add `--peers ~/ai-runs/harness/runs/B ~/ai-runs/harness/runs/C`. A run stuck where every build is stuck is a route fault and is set aside; a run stuck where the others weren't fails G14.
- The parts judged by eye (G6's screenshots at live, G10's sample frames, G11's captures, G12's screenshots, G14's and G15's visual reviews, the checklist's eye parts) go to critics as packs with hidden build letters: `m1 letters --pack <kind> --builds A=$HOME/ai-runs/harness/runs/A,B=… --out <folder>`, then each critic's verdict with `m1 verdict …` (or `m1 answer --pack ID --file ANSWERS`), then `m1 report` again with `--judging H/judging`.

### The builder check (for the teams)

```sh
node ../builder-check/watch.mjs --clone ~/Code/nerdy-games/.helpers/<team-clone> --team <team> --port 9450 --proxy-port 9451
```

One watcher per team clone (team k gets ports 9450+2k and 9451+2k). A team drops a request file in its clone; the watcher copies the build out, checks it in headless Chrome and writes the results back into the clone. `builder-check/README.md` says what the teams do and what comes back.

## What each output file is

**A build taken in**, `H/builds/<build>/`: `files/` (the build as served), `br/` (the Brotli copies), `intake.json` (every file's size and SHA-256).

**A run**, `H/runs/<build>/<run-id>/` (the run id is `<UTC time>-<job>-<sequence>-<browser>-<tier>`):

| File | What it is |
|---|---|
| `run.json` | what ran: build, job, sequence, browser and version (with its sandbox and its GPU at the start and end), tier, address, times, `result` (`ok`, `void` or `error`) and why, and `test: true` for a run that can't count (placeholder kit data, shortened numbers, headless measured runs, Playwright's Chromium, the WebKit stand-in for Safari) |
| `kit-data.json`, `conditions.json` | the kit data the page was served; the Mac's state (power, display, idle load before the run, other work during it, browser versions, and Playwright's switches dropped from Chrome's launch) |
| `probe/<stream>.ndjson` | what the probe recorded in the page: `env` (window, pixel ratio, frame rate), `graphics` (WebGPU or WebGL2), `frames` (every drawn frame's time), `phases`, `events`, `state` (the game state each frame), `inputs`, `loss`, `captions`, `golden`, `log` and `end`; after a reload, a later page load's lines are in `<stream>.load<k>.ndjson`; `posts.ndjson` lists every post the server took |
| `server.ndjson`, `proxy.ndjson` | every request the build server answered; every connection the guard proxy allowed or refused |
| `console.ndjson`, `network.ndjson` | the page's console and errors; every request and WebSocket the page made, each with its initiator (Chrome only) |
| `memory.ndjson`, `memory.json` | warm runs: the tab's and the GPU process's memory every 10 s; resident (at the end of the measured routes) and peak (the highest from the soak's start to then) |
| `gpu.json`, `trace-<phase>.json.gz` | gpu runs: GPU time per frame over each R9 phase, split at the frames the build drew, and the frame cross-check of those frames against Chrome's own trace for each R7 and R9 phase |
| `download.json` | download runs: the speed, bytes and times to each mark, time to first play, the first-play check |
| `page.html`, `page.json`, `screens/` | load-check: the page source, its title and visible text, and a screencast (`screens/index.ndjson` lists the frames); check runs keep their screenshots (G6 at live, G12) in `screens/` |
| `loss.json` | g6-loss runs in Chrome: when the harness crashed the GPU process |
| `capture/`, `capture.json` | capture runs: `capture/<route>.mp4` (1920 by 1080, 60 fps), `capture/stills/` and `capture/crops/` (the PNGs the kit asks for), `capture/frames.ndjson` (which state each video frame shows); `capture.json` sums the capture up |
| `metrics.json` | the run's numbers and checks, written by `m1 report` (or `m1 analyze --run DIR`) |

**A report**, `H/reports/<build>/`: `gates.json` (every gate's result, the graphics path in each browser, the first-play check, the frame cap and the frame cross-check), `gates/<gate>.json` and `checks/<check>.json` (every check with its numbers and reason), `checks.json` (the measured checklist checks: captions, K10, K13, K14, K19, render size), `measured.yaml` (the measured fields as they go into the team's report, with a comment above any field a check flags), `reruns.json` (the 5% rule), `first-play.json`, `frame-cap.json`, `cross-check.json`.

**Judging**, `H/judging/`: `checklist.json` (every build's checklist parts, measured and judged), `packs.json` (each pack `m1 letters` made, without its builds), `verdicts.ndjson` (each critic's verdict by pack and letter), `answers/`, and `key.ndjson` (which letter is which build; only you can read it, and nothing prints it until `m1 letters --open`).

## Ports

Everything listens on loopback only, 9440 to 9459, and a port already in use stops the start, so the harness never talks to a server it didn't start.

| Port | Use |
|---|---|
| 9440 | the guard proxy (every request to anywhere else is refused) |
| 9441 | the three other tabs' pages |
| 9442 to 9449 | one build each |
| 9450 to 9457 | the builder check (two per team) |
| 9458, 9459 | roost-core's and the harness's own tests |

Each command takes `--tabs-port` and `--proxy-port`, so runs of separate builds can go side by side on their own ports (each with its own `--lock`) when nothing is being measured.

## Tests

```sh
node tools/test.mjs                 # every unit's plain tests (server, probe, driver-and-measure, report-and-gates, builder-check)
node tools/test.mjs --browsers      # the tests that open browsers (Chrome, Playwright's WebKit and Firefox)
node tools/test.mjs --e2e           # the stand-in build end to end, every fault included
npm run -s build:probe -- --check   # probe.js matches probe/src/
npm run check:types
cd ../../roost-core/node && npm test   # roost-core: golden cases in Node and four browsers, the property test against the twin
```

The tests use ports 9442 to 9459 and move with environment variables (`M1_TEST_PORT_E2E`, `M1_TEST_PORT_DRIVER`, `M1_TEST_PORT_BC`, `M1_TEST_PORT_BUILD`, `M1_TEST_PORT_TABS`, `M1_TEST_PORT_PROXY`, `M1_TEST_PORT_UPSTREAM`, `M1_TEST_PORT_BUILD2`, `M1_TEST_PORT_REPLAY`); run one test command at a time. On a busy Mac the driver's tests use relaxed idle limits unless `M1_TEST_IDLE=real` is set. The probe's g2-pad test, which leaves the page mid-run, can fail under a very heavy load (it failed in WebKit four times and in Chrome once at load averages of 155 to 260 on 2026-11-05, and passed in all three browsers at 90): the post in flight then holds more state lines than keepalive's 60 000 bytes, so by design (DESIGN.md §5.7) the `pagehide` post sends nothing.

**Switches for testing the harness itself** (every run they touch is `test: true`, and `m1 report` takes such runs only with `--allow-test`):

| Switch | What it does |
|---|---|
| `m1 run … --headless` | runs the headed jobs (warm, gpu, download, load-check) headless, at 60 Hz |
| `m1 run … --browser chromium` | runs a job in Playwright's Chromium instead of the installed Chrome |
| `m1 run … --test-overrides FILE` | changes kit numbers for the run, such as `{ "n": { "soak_ms": 120000, "soak_every_ms": 30000 } }` for a 2-minute soak |
| `m1 safari … --stand-in webkit` | Playwright's WebKit, headless, does the lead's Safari steps (use `--safari-60fps on`: headless WebKit draws at 60 Hz) |
| `m1 report … --chromium-as-chrome` | reads the Chromium runs as Chrome's |
| `m1 report … --webkit-as-safari` | reads the WebKit stand-in's runs (`m1 safari --stand-in webkit`) as Safari's |
| `m1 report … --stand-in-scene FILE` | judges visibility and contact against the stand-in build's own shapes (`fixtures/mock-build/dist/world.json`) while the kit has none |
| `?m1-fault=<name>` on the stand-in's page (`--page 'index.html?m1-fault=slow'`) | switches on one of its 27 faults (DESIGN.md §11); `csp-wide` is the copy in `fixtures/mock-build/dist/csp-wide/` |

## What it can't do yet

- **No real kit yet.** `kit/routes/` is missing, so kit data is a placeholder (`fixtures/placeholder/`): every run is a test run, `m1 report` takes them only with `--allow-test`, and the visibility and contact checks have run only on the stand-in build's own shapes (`--stand-in-scene`), never on the kit's collision files. Everything that reads routes, the bot's paths and the collision shapes needs running again once `kit/routes/` and the kit's assets exist.
- **Safari is untested.** Safari must not be opened here, so `m1 safari`'s printed steps, finding Safari's processes and measuring their memory have never run. Playwright's WebKit stands in (`--stand-in webkit`), and `m1 report --webkit-as-safari` reads those runs as Safari's, for tests only.
- **How GPU time is measured is yours to settle (BOC-71).** The spec's first choice, Instruments' Metal System Trace, would need Developer Mode on and an Instruments permission that asks for an administrator password at every recording (two system security changes for you to make, then `m1 gpu-method --probe` again); the Metal recording code has never run. Its fallback, Chrome's own trace (`chrome-trace`), times the GPU process's CPU work, which render size and shader cost hardly move. So `m1 gpu-method --probe` now picks `gpu-process-time`: the GPU time macOS counts for Chrome's GPU process (what Activity Monitor's GPU time shows), read with no permission, which does show render size and shader cost. `m1 gpu-method --set chrome-trace` picks the spec's own words instead, and the gpu job then records `gpu-process-time` beside it. Either way the time is split at the frames the build drew, not at Chrome's presented frames. `H/gpu-method.json` still says `chrome-trace`, as the probe chose on 2026-11-03, before `gpu-process-time` existed: run the probe again, or set one, before measuring a build.
- **Under load a GPU trace can start late**, while Chrome is still closing the previous phase's trace (on 2026-11-05 both top-tier gpu runs traced only 50% and 26% of R9-busiest#2). Such a gpu run is now void (`trace: …` in `run.json`, the phase listed in `gpu.json`'s `cross_check.uncovered`) and runs again, as one of Playwright's Chromium's did that day; when Chrome keeps up, the traces start 6 to 110 ms into their phases.
- **Check runs have no frame-rate check.** Only the measured runs check the window and the frame rate (DESIGN.md §5.4). On 2026-11-05 Playwright's WebKit drew two check runs at a steady 8 and 20 frames a second from partway in (20:37 to 20:48 UTC, under load), and they counted: one gave G6 a 203.7 s recovery instead of 0.35 s. On 2026-11-06 (04:06 UTC) it happened again, in the WebKit stand-in's g6-loss-chimes: WebKit drew 5 frames a second from the loss on, so no control probe moved the player in the frame after it (a 100 ms press between frames 200 ms apart), and the run gave up after the kit's 30 minutes, failing G6; run again alone, it recovered in 0.34 s, and the report counts the later run of a slot. If a WebKit run's numbers look odd, look at its `probe/frames.ndjson` and run it again.
- **The idle check can't pass on this Mac while other work runs** (other jobs kept the load average between 60 and 260 on 18 cores, and the CPU 70 to 96% busy before every run on 2026-11-05 and 06). The tests and the stand-in runs used `--idle-cpu 100 --idle-gpu 100 --idle-window 1`; real measured runs need a quiet Mac.
- **Chrome's version isn't pinned** (that needs a change to Chrome's updater, a system setting). It updated itself from 156 to 158 between 2026-11-03 and 2026-11-05. `m1 rotate` notices a version change and stops with exit 3.
- **Nothing full length has run.** The stand-in runs used a 2-minute soak and shortened waits through `--test-overrides`; a real 30-minute soak, `m1 run capture --sequence all` and a whole rotation over several builds haven't run.
- **K13's quiet rule has no route that tests it.** No route or check sequence makes the player jump, climb or fall while a Tassel line plays, and the spec doesn't ask for one, so a build that lets a line play through a jump passes K13 on every placeholder route (the stand-in's no-pause fault does). K13 fails it, as it should, on a g12-ladder run with a Space press added while Tassel speaks (the end-to-end test's own press, `test/e2e/roost.test.mjs`).
- **G14's bot-stuck runs need every build's runs** (`--peers`, above). Without them, a bot-stuck run needs you.
- **Some checklist checks aren't built** (DESIGN.md gap 51 and §15): K01 to K07, parts of K08, K09, K15 to K18, K24's measured part and K25; the item rubrics, the review prompts, the six feel clips' cut points and the points arithmetic aren't in the spec yet.
- **R7's and R8's sound tracks are silent**: the kit's sound files don't exist yet.
- **The end-to-end tests judge with their own checks** (`test/e2e/checks.mjs`); what the build-off uses is `m1 report`'s checks, which the integration ran on every fault.
- **Some answers are yours, by design.** The spec sets no consequence for these, so the report shows them to you rather than deciding: a build that breaks the frame cap, or calls `drawn()` twice in a frame or outside a requestAnimationFrame callback, fails the frame cap check, and its frame-rate shares, if they pass, need you (DESIGN.md gap 21); a failed frame cross-check needs you, with the fields it touches flagged in `measured.yaml` (gap 29); a mark stamped earlier than it was made needs you (gap 63); a build that loads the harness's own `/m1-kit/` files needs you (gap 64); G9 fails a CSP with hash or nonce sources or a narrower `default-src` (gap 42); and the soak's chirps are yours to judge (gap 65).
- **The frame cross-check runs only in Chrome's gpu runs.** The warm runs that G4 and G5 judge aren't traced (the review's fix left them as they are), so their frames aren't cross-checked, and Safari has no trace at all (`measurement.frame_times`, gap 29).
- **The team-speed checks aren't part of the harness yet.**
