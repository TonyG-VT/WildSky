# Performance

No measurements yet. They start with the M1 builds on this Mac, the only machine we have. It's an Apple M5 Max (40-core GPU, 128 GB), far stronger than most modern machines.

## The gates (from the approved plan, changed on 2026-10-26 and 2026-10-27)

The game targets current browsers on modern machines. Supporting old devices or the older graphics path (WebGL2) isn't a goal, but an engine that draws only through WebGL2 can still enter M1 and must meet the same gates in current Chrome and Safari (Claude's choice, 2026-10-27).

| Gate | Target |
|---|---|
| Frame rate | 60 fps steady on this Mac (95% of frames under 17 ms, 99% under 20 ms), in current Chrome and Safari, after 30 minutes of play with other tabs open, on whichever graphics path the engine draws with (WebGPU, or WebGL2 for an engine that has only that) |
| Busiest scene | the same target with ten Gearlings, townsfolk, a herd, Tassel and the player on screen at once |
| Stability | 0 tab reloads in a 30-minute run with fast travel between areas while it rains and characters talk (60 minutes for the finished slice). If the graphics device is lost mid-mission, the game recovers at a safe spot |
| Math | 100% of test cases and replays match in Chrome's, Safari's and Firefox's engines |
| Network | no calls to any other site: every build blocks them, and tests fail if one is tried |
| Feel | controls respond within 1 frame; the camera never fully hides the character and shows at least 30% of it in 99.5% of frames; every fall returns the child within 2 seconds; jump forgiveness tests pass |
| Characters | every clip of every character looks natural, not stiff: feet stay planted while they bear weight (the foot check passes); hands meet what they hold, push or touch (fingers and palm within 3 mm of a gripped surface, never more than 1 mm inside it); no visible surface passes into another (body, fingers, clothing, held items: nothing deeper than 2 mm); joints stay inside natural limits; nothing pops between clips; rigid parts (soles, buckles, tools, clockwork) don't bend. Automated checks on every clip, plus a Claude visual review of close-up renders and in-engine captures of every clip and every pick-up and use |
| Movement | the player can walk or run wherever the world invites them and never passes through a solid: a collision sweep finds no solid the player's feet go into or through, and no part of the player's body is ever inside one, a bot reaches every intended spot with each verb that place needs (walk, run, jump, auto-mantle, climb, slide, glide, carry, push, pull and the rest), and nothing traps the player (no stuck spots, no pits without a way out, no falling through the ground). Automated checks, plus a Claude visual review |
| World | structures connect: every seam closes (no gap over 1 mm where pieces meet), no object passes into another unless it is meant to, everything rests on what holds it (nothing floats; nothing sinks into a hard surface; things that belong in the ground, like posts and rocks, are set into it on purpose), doors and windows fit their frames and openings, and every object is at its real size against the 1.25 m Skywright. Automated checks on every scene and prop, plus a Claude visual review that each object makes sense where it is |

There's no download limit. The user said "That limit is honestly meaningless to me. I never chose the 5 MB download limit. I mean, 5 MB is honestly tiny. I'm watching a YouTube trailer, and it's 480 MB." and then "Yes: drop the 20 MB limit and the 20- and 30-second wait limits too. Keep measuring the wait, and faster loading can still earn some points in the engine score." (2026-10-27). Every report still records the bytes downloaded before the first interactive frame and before first play, and the time to first play on 25 Mbps and 7.2 Mbps. First play means moving and doing one real thing, with collisions and the needed sounds ready (a loading screen doesn't count). In M1, a faster-loading build earns some of the load-time points on the scoring sheet.

### Which gates apply when

The characters, movement and world gates come from the user's words of 2026-11-01 (`docs/decisions.md`): "it should all look natural and NOT jarring and stiff", "they don't walk through solid objects" and "It's not overlapping or going into other objects when it shouldn't. Walls and doors and other objects connect properly when needed." Their numbers are Claude's first values; they get tighter wherever the research or the renders show a problem they let through. In M1 the kit's characters, props and the bakery pass the characters and world gates before any team gets them, and every build passes the movement gate and the in-engine contact checks on the roost piece.

The table is the finished slice's. Each milestone checks every gate on what it builds:

- **M1, the roost build-off:** the frame rate, busiest scene, stability, math, network and feel gates, as `kit/m1-roost.yaml` (gates, G1 to G6 and G8 to G11) applies them to the roost piece, with jump forgiveness scored on the feel checklist instead (K26). Its busiest scene is ten Gearlings, Tassel, Rafi and the player on screen at once, and its stability run has no fast travel, other areas or rain, because the piece has none: it is a 30-minute soak that jumps between far-apart spots as the stand-in for travel (the kit's OQ-05 and OQ-09, settled by the lead on 2026-10-27). Movement and the contact parts of the characters and world gates are measured and scored inside the feel score, not gated, and no shared asset has to pass the characters or world gate first (the lead's rulings M5 to M7 of 2026-11-06, after the user's "Do the minimum needed to make a well-thought-out game engine selection"; `kit/m1-scoring.yaml`, feel.measures).
- **M2, the opening:** the busiest scene with every character the opening has on screen at once, and the stability run across the opening's places.
- **M3, the slice:** every gate in full, as the table says: townsfolk and a herd in the busiest scene, and fast travel between areas while it rains and characters talk.

This Mac's numbers show trends, not what weaker machines get. Every report also records the lowest quality tier's GPU time per frame on this Mac, as the stand-in for weaker modern machines. It has no limit (nothing the user said sets one); in M1 it breaks ties between builds (2026-10-30).

## How a measurement is recorded

Each row: date, build (commit), engine, device, browser, tier, conditions (power source and energy mode, warm-up minutes, tabs open), scene or route, frame-time percentiles (p50, p95, p99), the lowest tier's GPU time per frame, memory (resident and peak), download bytes and times, and a link to the raw report. Runs repeat 3 times; results that vary more than 5% are rerun. Only warm runs count toward the frame-rate and busiest-scene gates: after 30 minutes of play, with other tabs open. Other runs are listed separately.

## Measurements

(none yet)
