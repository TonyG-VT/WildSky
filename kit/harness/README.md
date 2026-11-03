# kit/harness: how the lead runs the M1 harness

The harness measures every M1 build the same way, whatever its engine. It takes a build in, serves it over HTTPS with the same headers as every other build, drives browsers at it with the probe (`probe.js`, which the build loads first), and checks what comes back against `kit/m1-roost.yaml`. `DESIGN.md` here is the design (its "Changes during build" section says where the code goes past it), and `kit/roost-core/` is the roost logic every build shares.

Everything below was run on the stand-in build (the mock build in `fixtures/mock-build/`, a test fixture) on 2026-11-03. Nothing has run on a team's build yet.

## Before anything (once)

```sh
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"   # Node 22
cd ~/Code/nerdy-games/aetherwild/kit/harness/node
npm ci                                  # the harness's own packages, from the lockfile
node bin/m1.mjs certs                   # the local HTTPS certificate (mkcert), kept in ~/ai-runs/harness/certs/
node bin/m1.mjs kit-data --check        # checks the kit: every number, id, route and asset; writes nothing
node bin/m1.mjs kit-data                # writes ~/ai-runs/harness/kit-data.json, which every run is served
node bin/m1.mjs gpu-method --probe      # picks how GPU time is measured (see "What it can't do yet")
```

Every command below runs from `kit/harness/node` as `node bin/m1.mjs <command>`, written `m1 <command>` here. **H** means `~/ai-runs/harness/` (the `M1_HOME` environment variable moves it). Nothing the harness makes goes inside the repo.

Exit codes: 0 done; 1 an error (the message says what); 2 wrong usage (it prints the right one); 3 the lead is needed (a run still void after its retries, a 5% rule rerun due, or a gate needing the lead).

Playwright's browsers are already in `~/Library/Caches/ms-playwright`, and the installed Google Chrome is used with a fresh temporary profile for every run. The harness never uses anyone's own browser profile and never drives Safari.

## One command per job

Each build gets its own port, 9442 to 9449 (`--port`). The examples use build A on 9442.

### 1. Take a build in

```sh
m1 intake --root ~/Code/nerdy-games/.helpers/<team-clone> --rel engine-tests/<team>/<build-folder> --dest ~/ai-runs/harness/builds/A
```

It copies the build out of the team's clone without following links and with no size limit, compresses every file with Brotli where that makes it smaller, and writes `intake.json` (each file's size and SHA-256). The team's clone is never run. To look at a build by hand: `m1 serve --staged ~/ai-runs/harness/builds/A --port 9442`, then open `https://localhost:9442/`.

### 2. Run Chrome

```sh
m1 run check --build A --staged ~/ai-runs/harness/builds/A --port 9442 --sequence all
m1 run load-check --build A --staged ~/ai-runs/harness/builds/A --port 9442
m1 rotate --builds A=$HOME/ai-runs/harness/builds/A,B=$HOME/ai-runs/harness/builds/B --jobs download,warm,gpu --ports 9442-9443
m1 golden-job --build A --runs ~/ai-runs/harness/runs/A --out ~/ai-runs/harness/golden/A.json
m1 run golden --build A --staged ~/ai-runs/harness/builds/A --port 9442 --job-file ~/ai-runs/harness/golden/A.json
```

- `check --sequence all` runs every check sequence the kit lists (32 of them: G1, G2, G3, G6's device losses in Chrome and WebKit, G10, G12, G14, G15, K14 and the R7 to R9 check runs), headless, one after another.
- `load-check` opens a visible Chrome window: the page source, a screencast up to first play, and the page's text (G9, G11, the first-play check).
- `rotate` runs the measured jobs of every build back to back, the order turning each round: `download` (both throttled speeds, three runs each), `warm` (the soak with three other tabs open, then R7 and R9 three times) and `gpu` (GPU time over R9 at both tiers). One build's measured job alone is `m1 run warm` (or `gpu`, `download`) with the same flags as `check`.
- `golden-job` collects the golden cases and the roost logs the build's runs recorded; `run golden` has the build answer them in Chrome, WebKit and Firefox, and runs the same job through roost-core itself (`pages/replay.html`).
- Warm, gpu, download and load-check open a visible Chrome window on the main display: leave the Mac alone until they end. `--headless` runs them headless at 60 Hz, which counts only as a test.
- Every run first waits until the Mac is idle (under 5% CPU and 10% GPU over 10 seconds, waiting up to 10 minutes: `--idle-cpu`, `--idle-gpu`, `--idle-window`, `--idle-wait`) and holds the machine lock (`H/machine.lock`), so two runs that use the machine never overlap.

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

R1 to R9 (R9 at both tiers) as 60 fps video, with the stills and crops the kit asks for, headless Chrome stepped one frame at a time so nothing is dropped. About 70 to 80 minutes per build. `--sequence R1-vista` records one route.

### 5. Fill the report

```sh
m1 report --build A --runs ~/ai-runs/harness/runs/A --team-report <the team's m1-report.yaml> --write
```

It reads every run of build A (the latest good run of each kind counts), works out the measured numbers, and with `--write` fills the measured fields of the team's report. Without `--write` it only writes `H/reports/A/`. It never opens a browser.

### 6. Check the gates

The same `m1 report` judges every gate and prints one line per gate: `pass`, `fail` or `needs-lead`. The details are in `H/reports/A/gates.json` and `gates/<gate>.json` (each check, its numbers, and why it failed or needs you). When it exits 3:

- `reruns.json` lists any measured job the 5% rule wants run again: run it with `m1 rotate … --reruns ~/ai-runs/harness/reports/A/reruns.json` (Chrome) or `m1 safari` again (Safari), then `m1 report` again.
- the parts judged by eye (G6's screenshots at live, G10's sample frames, G11's captures, G12's screenshots, G14 and G15's visual reviews) go to critics as packs with hidden build letters: `m1 letters --pack <kind> --builds A=$HOME/ai-runs/harness/runs/A,B=… --out <folder>`, then each critic's verdict with `m1 verdict …`, then `m1 report` again.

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
| `run.json` | what ran: build, job, sequence, browser and version, tier, address, times, `result` (`ok`, `void` or `error`) and why, and `test: true` for a run that can't count (placeholder kit data, shortened numbers, headless measured runs, Playwright's Chromium) |
| `kit-data.json`, `conditions.json` | the kit data the page was served; the Mac's state (power, display, idle load before the run, browser versions) |
| `probe/<stream>.ndjson` | what the probe recorded in the page: `env` (window, pixel ratio, frame rate), `graphics` (WebGPU or WebGL2), `frames` (every drawn frame's time), `phases`, `events`, `state` (the game state each frame), `inputs`, `loss`, `captions`, `golden`, `log` and `end`; after a reload, a later page load's lines are in `<stream>.load<k>.ndjson` |
| `server.ndjson`, `proxy.ndjson` | every request the build server answered; every connection the guard proxy allowed or refused |
| `console.ndjson`, `network.ndjson` | the page's console and errors; every request the page made (Chrome only) |
| `memory.ndjson`, `memory.json` | warm runs: the tab's and the GPU process's memory every 10 s; resident (at the end of the routes) and peak |
| `gpu.json`, `trace-<phase>.json.gz` | gpu runs: GPU time per frame over each R9 phase, and the frame cross-check against Chrome's own trace |
| `download.json` | download runs: the speed, bytes and times to each mark, time to first play |
| `page.html`, `page.json`, `screens/` | load-check: the page source, its title and visible text, and a screencast (`screens/index.ndjson` lists the frames); check runs keep their screenshots (G6 at live, G12) in `screens/` |
| `loss.json` | g6-loss runs in Chrome: when the harness crashed the GPU process |
| `capture/`, `capture.json` | capture runs: `capture/<route>.mp4` (1920 by 1080, 60 fps), `capture/stills/` and `capture/crops/` (the PNGs the kit asks for), `capture/frames.ndjson` (which state each video frame shows); `capture.json` sums the capture up |
| `metrics.json` | the run's numbers and checks, written by `m1 report` (or `m1 analyze --run DIR`) |

**A report**, `H/reports/<build>/`: `gates.json` (every gate's result, the graphics path in each browser, the first-play check and the frame cap), `gates/<gate>.json` and `checks/<check>.json` (every check with its numbers and reason), `checks.json` (the measured checklist checks: captions, K10, K13, K14, K19, render size), `measured.yaml` (the measured fields as they go into the team's report), `reruns.json` (the 5% rule), `first-play.json`, `frame-cap.json`.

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

## Tests

```sh
node tools/test.mjs                 # every unit's plain tests (server, probe, driver-and-measure, report-and-gates, builder-check)
node tools/test.mjs --browsers      # the tests that open browsers
node tools/test.mjs --e2e           # the stand-in build end to end, every fault included (M1_TEST_PORT_E2E moves its ports)
npm run -s build:probe -- --check   # probe.js matches probe/src/
npm run check:types
cd ../../roost-core/node && npm test   # roost-core: golden cases in Node and four browsers, the property test against the twin
```

## What it can't do yet

- **No real kit yet.** `kit/routes/` is missing, so kit data is a placeholder (`fixtures/placeholder/`): every run is a test run, `m1 report` takes them only with `--allow-test`, and the visibility and contact checks have run only on the stand-in build's own shapes (`--stand-in-scene`), never on the kit's collision files.
- **Safari is untested.** Safari must not be opened here, so `m1 safari`'s printed steps, finding Safari's processes and measuring their memory have never run. Playwright's WebKit stands in (`--stand-in webkit`), and `m1 report --webkit-as-safari` reads those runs as Safari's, for tests only.
- **GPU time comes from Chrome's own trace**, the spec's fallback. Instruments' Metal System Trace would need Developer Mode on and an Instruments permission that asks for an administrator password at every recording (two system security changes for you to make, then `m1 gpu-method --probe` again).
- **The idle check can't pass on this Mac while other work runs** (other jobs used most of the CPU). The tests and the stand-in runs used `--idle-cpu 100 --idle-gpu 100 --idle-window 1`; real measured runs need a quiet Mac.
- **Chrome's version isn't pinned** (that needs a change to Chrome's updater, a system setting); `m1 rotate` notices a version change and stops with exit 3.
- **Nothing full length has run.** The stand-in runs used a 2-minute soak and shortened waits through `--test-overrides`; a real 30-minute soak and a whole rotation over several builds haven't run.
- **K13's quiet rule has no route that tests it.** No route or check sequence makes the player jump, climb or fall while a Tassel line plays, and the spec doesn't ask for one, so a build that lets a line play through a jump passes K13: the stand-in build's no-pause fault passed it on g12-ladder, R8-help and R7-playthrough. K13 failed it, as it should, only on a g12-ladder run with a Space press added while Tassel spoke (the end-to-end test's own press, `test/e2e/roost.test.mjs`).
- **G14's bot-stuck runs need every build's runs.** Whether a run that ended bot-stuck is a route fault (every build stuck at the same point) or the build's own fault can only be told with the other builds' runs: give them with `m1 report … --peers ~/ai-runs/harness/runs/B ~/ai-runs/harness/runs/C`. Without them, a bot-stuck run needs you.
- **Some checklist checks aren't built** (DESIGN.md gap 51 and §15): K01 to K07, parts of K08, K09, K15 to K18, K24's measured part and K25; the item rubrics, the six feel clips' cut points and the points arithmetic aren't in the spec yet.
- **R7's and R8's sound tracks are silent**: the kit's sound files don't exist yet.
- **The end-to-end tests judge with their own checks** (`test/e2e/checks.mjs`); what the build-off uses is `m1 report`'s checks, which the integration ran on every fault.
- **The team-speed checks** come later from a sealed add-on outside the repo.
