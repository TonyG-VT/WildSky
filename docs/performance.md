# Performance

No measurements yet. They start with the M1 builds on this Mac, the only machine we have. It's an Apple M5 Max (40-core GPU, 128 GB), far stronger than most modern machines.

## The gates (from the approved plan, changed on 2026-10-26)

| Gate | Target |
|---|---|
| Frame rate | 60 fps steady on this Mac (95% of frames under 17 ms, 99% under 20 ms), in current Chrome and Safari with WebGPU, after 30 minutes of play with other tabs open |
| Busiest scene | the same target with ten Gearlings, townsfolk, a herd, Tassel and the player on screen at once |
| Stability | 0 tab reloads in a 30-minute run with fast travel between areas while it rains and characters talk (60 minutes for the finished slice). If the graphics device is lost mid-mission, the game recovers at a safe spot |
| Download | at most 5 MB before the first interactive frame and 20 MB before first play. First play within 20 s on fast Wi-Fi (25 Mbps) and 30 s on slow (7.2 Mbps) |
| What "first play" means | moving and doing one real thing, with collisions and the needed sounds ready (a loading screen doesn't count) |
| Math | 100% of test cases and replays match in Chrome's, Safari's and Firefox's engines |
| Network | no calls to any other site: every build blocks them, and tests fail if one is tried |
| Feel | controls respond within 1 frame; the camera never fully hides the character and shows at least 30% of it in 99.5% of frames; every fall returns the child within 2 seconds; jump forgiveness tests pass |

### Which gates apply when

The table is the finished slice's. Each milestone checks every gate on what it builds:

- **M1, the roost build-off:** every gate, as `kit/m1-roost.yaml` (gates) applies it to the roost piece. Its busiest scene is ten Gearlings, Tassel, Rafi and the player on screen at once, and its stability run has no fast travel, other areas or rain, because the piece has none.
- **M2, the opening:** the busiest scene with every character the opening has on screen at once, and the stability run across the opening's places.
- **M3, the slice:** every gate in full, as the table says: townsfolk and a herd in the busiest scene, and fast travel between areas while it rains and characters talk.

This Mac's numbers show trends, not what weaker machines get. Every report also records the lowest quality tier's GPU time per frame on this Mac, as the stand-in for weaker modern machines; its limit is set from the M1 builds.

## How a measurement is recorded

Each row: date, build (commit), engine, device, browser, tier, conditions (power source and energy mode, warm-up minutes, tabs open), scene or route, frame-time percentiles (p50, p95, p99), the lowest tier's GPU time per frame, memory (resident and peak), download bytes and times, and a link to the raw report. Runs repeat 3 times; results that vary more than 5% are rerun. Only warm runs count toward the frame-rate and busiest-scene gates: after 30 minutes of play, with other tabs open. Other runs are listed separately.

## Measurements

(none yet)
