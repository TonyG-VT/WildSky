# What was measured (Riverheart, 24 to 26 November 2026, this Mac)

Read this when you need a yardstick: what a PlayCanvas page cost on this Mac, how cold starts grew, and what the tools print. These are one game's numbers on one machine, evidence for the method, not targets for another game. This Mac: Apple M5 Max, macOS 27.2.1; Playwright 1.64.1 with Chromium 156.0.8078.4 and WebKit 27.2; PlayCanvas 2.24.0.

## The engine check (`~/Code/nerdy-games/riverheart/ENGINE-CHECK.md`, 24 Nov 14:40-15:00)

A test scene (stand-in shapes, the studio's own grass, water and soft shadows) at 1920 × 1080, pixel ratio 1, headless, 5 s samples after 1.5 s. GPU ms a frame, average (slowest 5%):

| Test look | Chromium WebGPU | Chromium WebGL2 | WebKit WebGPU | WebKit WebGL2 |
|---|---|---|---|---|
| a | 4.91 (8.06) | 9.72 (14.08) | 4.71 (8.13) | no GPU timer |
| b | 2.85 (2.88) | 4.87 (5.08) | 2.91 (3.01) | no GPU timer |
| c | 2.12 (2.16) | 3.35 (3.45) | 2.21 (2.30) | no GPU timer |
| d | 2.82 (2.95) | 4.89 (5.02) | 3.18 (3.27) | no GPU timer |

- CPU 0.55 to 1.39 ms a frame; 59.97 to 60.02 fps; worst frame 19 ms. WebGL2 cost 1.5 to 2 times WebGPU on the same chip (capped at 60, so read it as a ratio, not as spare time).
- Empty caches (`checks/cold-start-quick.json`): page ready Chromium WebGPU 384 ms, Chromium WebGL2 803 ms, WebKit WebGPU 2,526 ms, WebKit WebGL2 832 ms; a look's first draw up to 1,724 ms (Chromium WebGPU) and 1,566 ms (WebKit WebGPU). Warm system shader cache: ready in 179 to 361 ms.
- Load: the JavaScript 1,443,110 bytes raw, 374,344 gzip, 289,012 Brotli; the meshopt model 28,172 bytes.
- CPU slowed 4 and 6 times (CDP `Emulation.setCPUThrottlingRate`, low test tier, 1366 × 768): CPU about 2 ms of a 16.7 ms frame (3 ms for the slowest 5%) at 6 times; 60 fps held; look switches up to 354 ms, because the engine builds shaders on the CPU before the browser compiles them. The graphics chip can't be slowed this way.

## The cover (`~/Code/nerdy-games/riverheart/checks/look/LOOK-TEST.md`, 24 Nov 18:40, Chromium, 1920 × 1080)

| Run | Time behind the cover | Slowest frame behind it | Slowest frame in the 2 s after it lifts |
|---|---|---|---|
| Nothing cached (every own shader rebuilt) | 1.27 s | 1,193 ms | 18.4 ms |
| Cached | 0.12 s | 39 ms | 17.7 ms |

Adding the page warm-up (fix1-stage, commit 3066178, 25 Nov 22:54) took the walk's frames over 50 ms from 19 (Build 2) to 6, then 4 (`~/ai-runs/riverheart/wed/notes/fix1-stage.md`).

## The speed probe on the whole game (`~/ai-runs/riverheart/perf/*/results.json`)

Chromium on WebGPU ("apple metal-3"), 1920 × 1080, pixel ratio 1, Metal cache emptied first (it held 5.4 to 253.4 MB), `--disable-gpu-shader-disk-cache`, new profile.

| Run | Ready | Shaders built before ready | Worst frame behind the cover | Sent before ready |
|---|---|---|---|---|
| 24 Nov 19:43, af2c41d | 3.89 s | 105 | 2,616.6 ms | 1.76 MB |
| 24 Nov 20:23, 47c9f12 | 3.92 s | 105 | 2,700 ms | 1.92 MB |
| 25 Nov 03:03, 9cb231a | 9.72 s | 558 | 2,300 ms | 17.8 MB |
| build-2, ad64cfe | 14.53 s | 1,068 | 5,333.1 ms | 18.5 MB |
| build-3, efd0cb1 | 21.55 s | 1,170 | 4,899.8 ms | 18.8 MB (13.0 MB Brotli) |
| build-4, c53941f | 23.97 s | 1,179 | 4,433.1 ms | 18.8 MB |
| build-4 rerun | 26.36 s | 1,179 | 9,882.9 ms | 18.8 MB |

- Every run failed Riverheart's own bar. In builds 2 to 4 every frame over 50 ms inside play built 0 shaders: the stalls were CPU texture painting and Chrome's page drawing, not shaders.
- GPU ms in play: about 2.5 to 2.85 (24 Nov), 4.7 to 9.5 (build-2), 5 to 7.5 (build-3), 3.3 to 9.5 (build-4).

## This skill's own proof runs (26 Nov 16:05-16:30, a copy of Build 4, Metal cache left warm because other jobs were running; load 6 to 14)

| Run (`scripts/first-visit.mjs`) | Path | Ready | Shaders before ready | After ready |
|---|---|---|---|---|
| Chromium 1920 × 1080 | webgpu | 7.2 s | 1,176 (784 modules, 392 pipelines) | 242 frames, worst 16.8 ms, 0 shaders, GPU 5.38 ms avg |
| Chromium `?device=webgl2` | webgl2 | 13.6 s | 248 (161 compiles, 87 links) | worst 33.4 ms, GPU 22.3 ms avg (capped, under load) |
| Chromium, CPU × 4, 1366 × 768 | webgpu | 14.9 s | 1,179 | CPU 9.88 ms avg against 2.34 unslowed |
| WebKit 1440 × 900 | webgpu | 24.7 s | 1,170 | about 50 ms a frame (20 fps), GPU 18.4 ms by WebKit's timer |

The same shader counts as Riverheart's cold runs show the counts don't depend on the cache; only their cost does. WebKit's frame rate and timer at that size aren't trusted (Pitfalls).

`scripts/engine-probe.mjs` (26 Nov 16:20, 640 × 360): all six cases drew on the path asked, HDR RG11B10F everywhere; GPU ms for one tiny scene read 2.35 (capped) on Chromium WebGPU, and 0.79 uncapped at 1920 × 1080, which is why GPU pricing runs uncapped.

## Memory in WebKit at iPad size (`IPAD-GAP.md` part 2, studio branch 92af857, 25-26 Nov)

| Path | Page process | Graphics process |
|---|---|---|
| WebGPU | 510 MB | 2,679 MB |
| WebGL2 | 575 MB | 1,636 MB (fresh browser; with no game open that process holds 380 MB) |

What the memory held (part 3): textures 342 MB (213 MB of it ten 2048 × 2048 character textures, the 4096 sun shadow map 32 MB), screen-size targets about 112 to 125 MB at 2160 × 1620 with 4x multisampling and bloom [estimate], meshes 118 MB of vertices and 15 MB of indices (59 MB of grass blades at 64 bytes each), decoded sound about 120 MB after the start screen to about 450 MB if every sound plays once [estimate].
