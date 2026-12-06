# kit/harness/builder-check: the builder check

The builder check lets an engine team see how its build fares in Chrome on this Mac's real GPU without running a browser itself. The team drops a request file into its own clone; a watcher the lead runs outside every sandbox takes the request, copies the build out of the clone, serves the copy, opens headless Google Chrome on it with a fresh profile and every other site blocked, runs a fixed set of checks, and writes the results back into the clone. `../DESIGN.md` §10 is the design, and its "Changes during build" section ("Builder-check unit", "Review fixes (2026-11-05)", "1.0.0 follow-up (2026-11-06)") says where the code goes past it.

## Running the watcher (the lead)

```sh
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"   # Node 22.18.0
node kit/harness/builder-check/watch.mjs --clone ~/Code/nerdy-games/.helpers/<team-clone> --team <team> --port 9450 --proxy-port 9451
```

One watcher per team clone. It runs until Ctrl-C or SIGTERM, which stop a check that is running (its copy is killed and its browser closed) and write what it found so far. `--team` is the team's folder under `<clone>/engine-tests/`: a team can only ask for builds inside its own folder.

| Flag | Default | What |
|---|---|---|
| `--clone DIR` | required | the team's clone |
| `--team NAME` | required | the team's folder under `engine-tests/` (letters, digits, `.`, `_`, `-`) |
| `--port N`, `--proxy-port N` | required | the build server's port and the guard proxy's; team k gets 9450+2k and 9451+2k (DESIGN.md §2) |
| `--once` | off | stop after one request has been answered (for tests and single checks) |
| `--poll-ms N` | 2000 | how often the clone is looked at (at least 100) |
| `--out DIR` | `H/builder-check` | where each check's working folder goes, as `<out>/<team>/<check>/` |
| `--kit-data FILE` | `H/kit-data.json` if it exists, else made from the kit at each check | the kit data the probe is served |
| `--certs DIR` | `H/certs` | the mkcert certificate (`node kit/harness/node/bin/m1.mjs certs` makes it) |
| `--profiles DIR` | `H/profiles` | where Chrome's fresh profile for each page goes; each is deleted when its page closes |
| `--lock FILE` | `H/machine.lock` | the machine lock (DESIGN.md §7.10) |
| `--check-ms N` | 3 600 000 | the time limit of one whole check: the copy, both pages and the results |
| `--page-ms N` | 900 000 | the time limit of the check page |
| `--min-free-gb N` | 5 | the check stops if the disk its folder is on falls under this many GB free, while copying or while a page runs; 0 turns it off |
| `--keep-copies` | off | keep each check's copy of the build (`staged/files`, `staged/br`) instead of deleting it |

Exit codes: 0 when stopped with every request answered; 1 when some check's results couldn't be written into the clone, or on an error; 2 for wrong usage or a `--clone` that isn't a folder.

**The machine lock.** The watcher takes a request only while nobody holds the machine lock, and holds it (kind `check`) for the whole check, so checks never run during a measured run, a capture or the Safari reports, and only one check runs on the machine at a time. While someone else holds it, a request waits untouched (not taken, renamed or read), and the watcher says once who holds it.

**What it says.** One line per step on stdout, `[builder-check <team>] …`, and the same as JSON lines in `<out>/<team>/watch.ndjson`.

## Asking for a check (the team)

1. Put the build in `engine-tests/<team>/<build_dir>/` in the clone.
2. Write the request to a temporary name in `local/m1-check/` (the root `.gitignore` ignores `local/`), then rename it to `local/m1-check/request.json`. The watcher takes a request only once it has sat unchanged for one poll, but the rename makes sure it never sees half a file.

```json
{ "format": "m1-builder-check/1", "id": "day2-first-look", "build_dir": "web", "page": "index.html",
  "tier": "top", "setup": null, "route": null, "seconds": 10 }
```

| Key | What it may be |
|---|---|
| `format` | `"m1-builder-check/1"` |
| `id` | 1 to 40 of `a-z`, `0-9` and `-`; the results go to `results/<id>/`, and a later check with the same id writes over them |
| `build_dir` | a path relative to `engine-tests/<team>/`: no leading `/`, no `.` or `..`, no empty part, no control character, at most 30 names, each at most 255 bytes |
| `page` | the page to open, relative to the build folder, with the same rules (at most 32 names), and not under `m1-kit/`, the harness's own path |
| `tier` | `"top"` or `"lowest"` (`quality_tiers.choosing`) |
| `setup` | `null`, or one of the kit's setups: `start`, `at-roost`, `grass-four-following`, `all-following`, `seven-at-roost`, `edge-walk` (as kit data lists them) |
| `route` | `null`, one of the kit's routes (`R1-vista` … `R7-playthrough`, `R9-busiest` and `R10-bakery`, as kit data lists them), or one of `g2-targets`, `g3-skip`, `g10-response`, `g10-baseline` |
| `seconds` | a number from 1 to 120: how long the route runs; required even with no route |

Exactly these eight keys, each once. Anything else (an unknown or missing key, a key written twice, a wrong value, not UTF-8, a byte order mark, not one JSON object, over 64 KiB) is refused, and every reason goes back in the results.

## What comes back

`local/m1-check/results/<id>/` gets `result.json` and the screenshots it lists (`screenshot.png`, and `setup.png` with a setup). `result.json` is written last, so once it is there the rest is too. The request itself is renamed to `local/m1-check/request.<check>.taken`, where `<check>` is the check's own id (the time the watcher took it, plus a random part).

```json
{ "format": "m1-builder-check-result/1", "id": "day2-first-look", "check": "20261103T075644Z-48a68c", "team": "team-a",
  "started": "…", "ended": "…", "ok": true, "refused": null, "error": null,
  "checks": {
    "load": { "ok": true, "status": 200, "hook_ms": 98 },
    "marks": { "ok": true, "first_interactive_frame_ms": 193, "first_play_ms": 212, "start_pressed": true, "started": true },
    "hook": { "ok": true, "version": "1.0.0", "missing": [], "wrong_type": [] },
    "console_errors": [], "failed_requests": [], "other_origins": [],
    "frames": { "n": 299, "p50": 16.665, "p95": 17.56, "p99": 17.675, "frame_cap_ms": 15, "under_cap": 0, "under_cap_share": 0,
                "same_raf": 0, "outside_raf": 0, "drawn_calls": 300, "call_times": { "n": 299, "p50": 16.67, "p95": 17.6, "p99": 17.7 } },
    "setup": { "name": "at-roost", "ok": true, "screenshot": "setup.png" },
    "route": { "id": "R7-playthrough", "mode": "check", "seconds": 8, "ok": true, "ended": "seconds", "ran_ms": 8001,
               "error": null, "events_total": 12, "events": { "roost-core-call": 6, "ask-way": 1, … } } },
  "screenshots": ["screenshot.png", "setup.png"], "harness": "…", "kit": "1.0.0",
  "request": { … }, "test": true, "browser": { "name": "chrome", "version": "…", "headless": true, "fallback_from": null },
  "graphics_path": "webgpu", "intake": { "files": 18, "disk_bytes": 215038, "served_bytes": 58645, "refused": [] },
  "proxy_blocked": [ … ], "kit_borrowed": [], "notes": [ … ], "cut": [] }
```

- **The checks.** `load`: the page's HTTP status and when the probe found `window.__m1` (within 120 s). `marks`: `m1:first-interactive-frame`, the probe's start press and `m1:first-play`, each within 120 s. `hook`: the hook's version, which must be the kit's (`1.0.0`), every function `test_hook.functions` names, and every state field and event with the keys and JSON types the kit gives (`../DESIGN.md` §4). A state field the kit doesn't name, or an extra key in one it does, is not checked and never a failure; an event type the kit doesn't name is listed in `unknown_event_types`, never a failure; and a kit shape the probe can't read is listed in `unchecked_fields`. So a build that still shows what 1.0.0 removed (state().line, Tassel's help_level, offer and speaking, the tally's drawn marks, the line, help and offer-declined events) fails only where it differs from what 1.0.0 still names: a touch target that `does` `tap_tassel`, say, is a wrong type. `frames`: over the 5 s after the start, the intervals between the rAF timestamps of the frames the build drew, one frame per timestamp, as the measured runs count them; with the kit's frame cap (`frame_cap_ms`, `quality_tiers.frame_cap`) and how many intervals were under it (`under_cap`, `under_cap_share`), how many `drawn()` calls came at a timestamp already drawn at (`same_raf`) or outside a requestAnimationFrame callback (`outside_raf`), all the calls (`drawn_calls`), and the intervals between the calls themselves (`call_times`, for reading only). Each of these rules a build breaks gets a line in `notes`, saying what the measured runs make of it: intervals under the cap, and `drawn()` calls outside a requestAnimationFrame callback, break the frame cap and fail G4; a call at a timestamp already drawn at is no second frame, so it is reported, not failed. A build that draws in a worker calls `drawn(performance.timeOrigin + ts)` on the main thread, `ts` being the worker's rAF timestamp (`../DESIGN.md` §5.1). `setup`: the setup, then `setup.png` 2 s later. `route`: the route, in a second fresh browser, run for `seconds` (it may end sooner on its own), with its events counted by type. Each check that fails says why in `why`.
- **The screenshot** is a CDP PNG at scale 1, 1600 × 900, taken 2.5 s after `m1:first-play` (halfway through the frame window); if first play never comes, it is taken when the page ends, and `notes` says so.
- **`ok`** is true when nothing went wrong in the harness, `load`, `marks` and `hook` pass, there are no console errors and no failed requests, no request went to another origin, the guard proxy refused no connection of the build's, and the setup and the route, when asked for, pass. Chrome's own request for `/favicon.ico` (and its console line) is listed with `browser_own: true` and doesn't count. The frame rules and `kit_borrowed` don't change `ok`; the notes name them.
- **`other_origins`** lists every origin other than the build's that the page asked for (from Chrome's own network log, websockets included), with `reached: false` when the guard proxy refused it. Any entry makes `ok` false. **`proxy_blocked`** lists every connection the guard proxy refused, by host and port. One that no page request or socket asked for, to one of Chrome's own background hosts (`node/driver/defaults.mjs` `CHROME_OWN_HOSTS`), is marked `chrome_own: true` and doesn't count; every other one makes `ok` false, as it fails G9-network, even when it left no request in the network log (a `<link rel=preconnect>`, a WebSocket).
- **`kit_borrowed`** lists the files under `/m1-kit/` (the harness's own path: its probe, roost-core, kit data, the route files) that the build loaded itself. The harness serves them only for its probe, so a shipped build would break without them: bundle your own copies. The report sends them to the lead.
- **`test: true`** means kit data is a placeholder (kit/assets/ or kit/routes/ is missing), so the check is a test check.
- **`intake`** is what the copy took: files, bytes on disk and as served, and `refused`, the entries it left out (links, special files, files with more than one hard link, bad names).
- **Routes R1 to R6** play only in capture mode in the probe (DESIGN.md §5.7), so they run stepped, with each frame answered at once and no stills kept, and `route.mode` says `capture`. R7, R9 and R10-bakery play in check mode, as their check runs do.
- **Cuts.** Strings are cut to 2 KB, lists to 200 items and the file to 1 MB; every cut is named in `cut`.
- **A refused request** gets a result with `refused` (the reasons), `checks: null` and no screenshots. It goes to `results/<id>/`, or to `results/<check>/` when the request has no readable id. A request that isn't a plain file (a link, a FIFO, a file with two names) or sits in a linked folder is refused the same way, without being read.
- **When results can't go into the clone** (for example `local/m1-check/results` is a link), nothing is written anywhere through the link; the results stay in the check's `send/` folder for the lead, and the watcher says so.

## What one check does

1. **Take:** `safeio.py take` renames `request.json` to `request.<check>.taken` and reads it, refusing anything but one plain file of at most 64 KiB.
2. **Parse** the request strictly (`request.mjs`), against kit data.
3. **Copy** `engine-tests/<team>/<build_dir>` with the server's intake (safeio.py's copy, both caps off, then Brotli and the manifest; DESIGN.md §6.4) into `<out>/<team>/<check>/staged/`. The copy runs in a child process of its own, which the check's time limit, the watcher's stop or the disk floor kill, process group and all.
4. **Serve** the copy on `--port` (HTTP/2 over TLS, exactly the files the intake listed), and start a guard proxy on `--proxy-port` that lets Chrome reach only `localhost:<port>`.
5. **The check page:** headless Google Chrome with the GPU (`--use-angle=metal`, WebGPU on) and its own sandbox on, a fresh profile, the kit's 1600 × 900 window at pixel ratio 2, all traffic through the guard proxy (loopback included), at `<page>?route=builder-check&tier=…&seed=1&m1-run=<check>[&m1-setup=…]`. The probe's builder-check sequence runs the hook check, the marks, the frames and the setup; the watcher takes the screenshots and records console errors, the network log and the proxy's refusals. A page that hasn't asked for `/m1-kit/probe.js` within 120 s is closed then.
6. **The route page,** when asked for: a second fresh browser at `<page>?route=<route>&tier=…&m1-run=<check>-route` (with `m1-mode=check` for R7, R9, R10-bakery and the check sequences), stopped `seconds` after the probe's first post, which it sends once it has found the hook, unless the route ends sooner.
7. **Results:** `result.json` and the screenshots go into the clone through `safeio.py write-results`.
8. **Clean up:** the browsers, the proxy and the server are closed, the profiles deleted, the copy deleted (unless `--keep-copies`), and the machine lock released.

The check's working folder, `<out>/<team>/<check>/`, keeps `request.taken` (the request's bytes), `kit-data.json`, `staged/intake.json`, `server.ndjson`, `check/` and `route/` (each page's probe posts, `console.ndjson`, `network.ndjson`, `proxy.ndjson`), `out/` (the screenshots), `send/` (exactly what went into the clone) and `check.json` (what was written where).

## Safety

- Everything in the clone is hostile data. Nothing from it runs outside Chrome, no command in it is run, and nothing in a request can make the watcher open another URL or file: the build folder is a path inside the team's own folder, the page a path inside the copy (each name percent-encoded into the URL), and the tier, setup and route come from fixed lists.
- `safeio.py` opens every path part from the clone's root with `O_NOFOLLOW`, so it never follows a link: the request must be a regular file with one link; the copy leaves links, special files and extra hard links out; results are written only into real folders, with a temporary file renamed into place, which replaces a link at a file's name instead of writing through it.
- The page runs in a fresh Chrome profile, with Chrome's own OS sandbox on (every renderer, GPU, network and storage process is checked to run sandboxed, and a check whose Chrome didn't is a harness error), behind a guard proxy that tunnels only to the build's own origin; WebRTC can't send UDP around it (`--force-webrtc-ip-handling-policy=disable_non_proxied_udp`), and Chrome's background networking is off.
- What the page sends back (the probe's posts and the `__m1driver` messages) is only data. The watcher reads the probe's files only up to a cap (4 MB, 64 MB for a route's events), keeps only plain JSON values from them, at most 6 levels deep, and cuts every string to 2 KB.
- One check at a time per watcher, each with a time limit (`--check-ms`, `--page-ms`, and for the route 120 s + `seconds` + 60 s), and the machine lock makes it one at a time on the machine.
- Not bounded (the lead's call): how many requests a page makes while it runs (Chrome's network log is kept in the watcher's memory until the page closes) and how much a page posts in all (it lands on disk under `<out>`, which the disk floor watches). Bounded: the posts the server holds in memory at once (256 MB in all; a post that doesn't fit gets 503 and the probe sends it again), the streams on one HTTP/2 connection (100 at once) and the page's calls the driver binding keeps (the first 10 000; the rest are counted).

## Tests

```sh
cd kit/harness/node
node tools/test.mjs builder-check              # request, results, safeio, copy, watch: no browser
node tools/test.mjs --browsers builder-check   # real checks of the mock build in headless Chrome
```

The browser tests use ports 9450 and 9451 (`M1_TEST_PORT_BC` moves them), which the driver unit's browser tests also use, so the two can't run at the same time. Every scratch folder is under `H/scratch/builder-check-tests/` and is deleted after each test file.

## Files

| File | What |
|---|---|
| `watch.mjs` | the watcher and its command line |
| `check.mjs` | one check: the copy, the server, the pages, the screenshots and the result |
| `request.mjs` | the request format and its strict parser |
| `results.mjs` | the result format, the cuts, and making the page's values safe |
| `safeio.mjs` | the watcher's calls to `safeio.py` |
| `safeio.py` | file input and output across the sandbox boundary (also used by `m1 intake`) |
| `intake-child.mjs` | the server's intake as a child process that the time limit can kill |
