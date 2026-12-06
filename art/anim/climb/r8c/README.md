# The trellis climb, round 8b's published files (tag r8c)

The game's own copy of the climb the motion proof published on 2026-11-05 (Kimi K3.1 Pro's round 8b, code commit
`7edd825` on `helper/motion-proof`, brought into this repo as the branch `helper/climb-8b`). Copied on 2026-12-06 by
the demo's save-first job from `~/Code/nerdy-games/.helpers/motion-proof/local/out/`, byte for byte, so the M1 tools
and later jobs stop depending on that helper clone, which the disk cleanup may remove one day.

| File | What | sha256 (first 16) |
|---|---|---|
| `skywright-climb.glb` | The Skywright (82 joints) with the six trellis-climb clips | 8f45c85644d6ac7c |
| `rafi-climb.glb` | Rafi (82 joints) with the six trellis-climb clips | ded175dca5a6155d |
| `skywright-test-trellis.glb` | The test trellis the Skywright's climb was fitted on (the same bytes as the clone's `test-trellis.glb`) | 8f78adad4db4e6b6 |
| `rafi-test-trellis.glb` | The test trellis Rafi's climb was fitted on | 7084d55da914dd65 |
| `*-climb-check.json`, `.md` | The builder's check of the published clips | |
| `*-climb-fit.json`, `*-climb-prejoin.json` | The fit's record and the joins before correction | |
| `REPORT.md` | The clone's climb report as of 2026-11-06 00:23: round 9's working notes on top (round 9 was stopped and never published), round 8b's report below them | |

The library's `aw-skywright` record still names the clone's `local/out/skywright-climb.glb`; it holds the same bytes as
`skywright-climb.glb` here.

## Where it stands (the lead's reruns, `~/ai-runs/climb-fix/r8b/lead-verify/`, gave Kimi's numbers exactly)

- The referee (`tools/anim/clearance_check.py`) passes both characters: 0 runs over 2 mm.
- The builder's check fails only the face in the bottom clips. The Skywright: `climb_on_bottom`, 2 frames (19.4 mm from
  his left hand) and `climb_off_bottom`, 11 frames (his released left hand crosses his face). Rafi: `climb_off_bottom`,
  12 frames (his face 1.5 mm into rung 5).
- Still wrong by eye: the first step from the roof reads as a wide split, and Rafi's free right hand falls 50.7 mm short
  of its target at f26 of `climb_up`.
- The films (`*-climb-side.mp4`, `*-climb-threequarter.mp4`) stay in the clone and in the lead's verify folder; they can
  be made again from these files with `tools/anim/render_climb.py --tag r8c`.
