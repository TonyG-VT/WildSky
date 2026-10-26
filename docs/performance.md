# Performance

No measurements yet. They start with the M1 entry tests on the real school devices.

## The gates (from the approved plan)

| Gate | Target |
|---|---|
| School-device frame rate | 30 fps steady (95% of frames under 36 ms, 99% under 40 ms) on both Chromebooks and the iPad 9, measured the way children play: on battery, battery saver on, after 30 minutes of play, other tabs open. The iPad 7 is measured too |
| Busiest scene | the same target with ten Gearlings, townsfolk, a herd, Tassel and the player on screen at once |
| iPad stability | 0 reloads in a 30-minute run with fast travel between areas while it rains and characters talk (60 minutes for the finished slice) |
| Download | at most 5 MB before the first interactive frame and 20 MB before first play; first play within 20 s on 25 Mbps Wi-Fi and 30 s on 7.2 Mbps |
| First play | moving and doing one real thing, with collisions and the needed sounds ready (a loading screen doesn't count) |
| Older graphics path (WebGL2) | everything works on it, and the game recovers if the graphics device fails mid-mission |
| Math | 100% of test cases and replays match, in every browser |
| Network | no calls to any other site |
| Feel | controls respond within 1 frame on strong machines and 2 on school devices; the camera never fully hides the character and shows at least 30% of it in 99.5% of frames; every fall returns the child within 2 seconds; jump forgiveness tests pass |

## How a measurement is recorded

Each row: date, build (commit), engine, device, tier, conditions (battery, battery saver, warm-up minutes, tabs open), scene or route, frame-time percentiles (p50, p95, p99), memory (resident and peak), download bytes and times, and a link to the raw report. Runs repeat 3 times; results that vary more than 5% are rerun. Only realistic runs count toward a gate. Plugged-in, cool runs are listed separately, and numbers from the studio Mac only show trends.

## Measurements

(none yet)
