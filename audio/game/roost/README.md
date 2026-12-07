# Rafi's roost: the sounds

The roost's sounds for Aetherwild's demo (lane roost-sounds, 2026-12-06 to 07): chalk on Rafi's board, a Gearling landing
on its perch, the Gearling families' moving sounds, and Tassel's help offer, which must not sound like a counting chime.
Every file here passed the studio's blind listening rounds with known-bad sounds mixed into every batch; the last rounds
judged these exact files played the way the game plays them, twice with different shuffles. The user hasn't heard them
yet: their listen comes before any copy is shown.

48 kHz, 16-bit WAV masters, mono. Web copies come from the export tool like the game's other sounds. Ids are in
`audio/manifest.yaml` (between the `roost-sounds` markers); when and how loud each plays is in `cues.json`; which take each
file came from, every edit and why is in `finish-record.json`. The tools are in `tools/audio/roost/` (its README).

| Folder | Files | For |
|---|---|---|
| `chalk/` | `mark-01..04` (0.30 s), `cross-01` (0.34 s) | Rafi's tally marks: one stroke per Gearling home, the fifth across the four. Cut to his stand-in clips' strokes (touch to lift: 0.30 s, the crosses 0.33 s), so each plays at the clip's `chalk_touch_s` and ends as the chalk lifts |
| `chalk/` | `number-01..03`, `circle-01`, `rub-01`, `canvas-01` | Rafi writing a number (only with a writing motion), a circle (only if drawn as a stroke), rubbing a number off with his sleeve, chalking 5 on the canvas cover |
| `perch/` | `land-01..03` | A Gearling landing on its perch, in the same frame as that perch's counting chime |
| `gearling/` | `step-01..09` | Legs (Yawn, Wag, Hike): one per foot that lands |
| `gearling/` | `rock-01..05` | Rocking (Champ, Nugget): one per forward rock |
| `gearling/` | `spring-01..06` | Spring hop (Boing): one per landing of a hop |
| `gearling/` | `shuffle-loop` | Shuffle (Dandy on the ground): a loop while it shuffles |
| `help/` | `offer`, `offer-alt` | Tassel's help offer, with its tail flick: the same sound every time (`offer-alt` is the spare, which passed every round too) |

Not here yet: the wheels (Cubby, Zoom, Tock) and Dandy's float. No sound for either passed: every wheels loop judged on
its own was heard as big, heavy wheels on gravel (played higher and faster too), and every float as a flag in wind or a
rough rattle, over ten rounds each. `cues.json` says so, and until one passes they play nothing.

The levels: one-shots sit at -18 LUFS momentary or the -1.5 dBTP cap (short, peaky ones a few dB under), loops at -23
LUFS integrated, each family evened to its median, so the gains in `cues.json` put them around the counting chimes: the
landing about 8 dB under a chime, the chalk about 12 dB under, the Gearlings' moving sounds 14 to 16 dB under before
distance, the help offer about 6 dB under.
