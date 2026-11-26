# Riverheart's numbers (evidence, not defaults)

Read this when you need to know what a working build used, to start your own tuning or to judge whether a number of yours is far off. Every value below was chosen for Riverheart's character, camera, haze and captions; re-tune them for another game, from pictures of its own page. Source: TonyG-VT/riverheart at main 87bc55b (2026-11-26) unless a note is named. H is the character's height (about 30.4 world units there). Paths under `src/`, `test/`, `tools/` and `checks/` are in `~/Code/nerdy-games/riverheart`; notes are in `~/ai-runs/riverheart/wed/notes/`.

## Path finding and the walker

| What | Riverheart used | Where |
|---|---|---|
| Body radius for the grid | 0.12 H | `src/player/player.ts` (`options.radius ?? 0.12`) |
| Cell size | max(0.25, 0.8 x radius): about 2.9 units | `src/player/grid.ts` |
| Most cells one search opens | 60,000 | grid.ts |
| Cells read ahead each frame | 600 | player.ts `WARM_PER_FRAME` |
| Stride | 0.545 H a second at the clip's own speed | walk.md; `src/player/body.ts` `WALK_STRIDE` |
| Turn | 300 degrees a second top, eased at 1500 degrees a second each second; a quarter turn in 0.35 to 0.8 s | walker.ts; walker.test.ts; fix1-player.md item 13 (walk.md's first version had 420) |
| Speed up / brake | 0.28 s to full speed; braking 1.4x quicker; never under 0.14 of full speed before the end | walker.ts |
| Turn on the spot | past about 75 degrees off: speed x clamp((cos off - 0.25) / 0.75) | walker.ts |
| Corners | passed within max(0.12 H, 0.9 cell); arrival within 0.005 H; the last step lands when within a step + 0.01 H and under 60 degrees off | walker.ts |
| Clip speed | at least 0.3 while moving; 0.45 while turning on the spot | walker.ts `clipSpeed` |
| Wall slides | tries 25, 50, 75, 90, 105, 120, 135 degrees each way; back at most 100 from the last slide; forgets after the wish moves 45; at least 0.45 of the step | walker.ts `SLIDES`, `SLIDE_BACK`, `SLIDE_FORGET`, `SLIDE_LEAST`; the patch in fix1-land-walker-slide.patch |
| Frame step | dt clamped to 0 to 0.25 s | player.ts update |
| Moved by something else | over 0.5 H forgets the named place; over 2 H snaps the camera | player.ts update |

## Taps, reach and following

| What | Riverheart used | Where |
|---|---|---|
| A tap | main button, under 12 px between down and up | player.ts |
| Ground under the pointer | from the near clip to min(far clip, 60 H), 0.2 H steps, 18 halvings | player.ts `groundUnder` |
| Reach for a tapped thing | 0.75 H unless the thing says (counted at 0.95 of it while walking); faces it when over 5 degrees off | player.ts `tapThing`, update |
| Tap where the body can't stand | nearest free cell within 12 radii; else back toward her in half-radius samples, up to 400 | grid.ts `nearestFree`; player.ts `standable` |
| Following a moving thing | re-plan every 350 ms; a gap of H beside it, 0.3 H ahead; hurry 1.3; the nearest free point within 6 H | player.ts `followStep` |
| Kneel and stand | walks first when over 0.15 H away; camera 1900 ms down, 1600 ms back; clips under 0.8 s replayed to take 0.8 s | player.ts; body.ts `EASED_SECONDS` |
| Footsteps | heel-down at 0.152, 0.418, 0.646, 0.882 of the 2.333 s walk loop (0.36, 0.98, 1.51, 2.06 s), found by forward kinematics, heel within 0.006 of its lowest | body.ts `WALK_FOOTFALLS`; walk.md; `~/ai-runs/riverheart/wed/walk-work/footfalls.mjs` |

## The follow camera (`src/player/camera-rig.ts`)

| What | Riverheart used |
|---|---|
| `FOLLOW` | distance 1.7 H, pitch 20 degrees, looks at 0.54 H up and 0.18 H ahead while walking, lens 50, nearest 0.55 H, clearance 0.12 H |
| Picked from | four variants shot on the game page: 2.45/17, 1.9/18, 1.55/20, 1.25/22 (`~/ai-runs/riverheart/wed/walk-work/follow-sweep.mjs`); nearer than 1.7 "her boots went behind the caption card"; haze hid 31% of her at 1.7 and 43% at 2.45 (walk.md) |
| Look smoothing | k = 1 - exp(-6 dt) |
| Swing behind her | rate 1.1 x moving x max(0, cos off): only while walking away from the camera |
| Recentre | after 1.2 s still and over 35 degrees off, at 1.3 a second; past 90 degrees it samples both ways round (4 points each) and goes the long way only when 0.1 of the distance clearer |
| Ways round a blocker (`DODGES`, [turn, lift] degrees) | [0,0], [0,14], [22,0], [-22,0], [0,28], [22,14], [-22,14], [45,0], [-45,0], [45,18], [-45,18], [70,10], [-70,10], [0,42], [100,14], [-100,14], [0,56]; clear means 0.92 of the distance; with none clear it switches only for a 0.12 gain; eases at 2.2 a second |
| Pulling in | at once; easing back out at 1.6 a second; ground sampled 24 times along the boom with the 0.12 H margin; blockers grown by the margin, skipped when they hold the look point; never nearer a blocker than 0.05 H |
| Body room | the eye kept 0.3 H from her middle, from 0.05 H below her feet to 1.1 H up |
| Pitch cap | 80 degrees |
| Great trunks | a column over 0.6 H wide gets 1.3x its room; roots to 1.9x its radius filled up to 0.9 H; from among them it looks down at least 60 degrees (after check2 and check3) |
| A doorway | a camera-only column, radius 0.4 H, 0.4 H inside the door, while she is outside (fix1-player.md item 2) |
| Turning toward a place the game wants reached (`AIM`) | 20 degrees round so the place sits past her, 20 degrees higher, looks 0.4 of the way there (at most 1.1 H out), eases at 1.4 and turns at 1.3 a second |

## Views solved from points (`framePose`, `views.ts`, `on-stage.ts`)

| What | Riverheart used |
|---|---|
| The solve | up to 5 centring passes to a 0.002 tolerance; 18 halvings between nearest and farthest; no point nearer the lens than 0.02 H; floor max(ground, water) + 0.06 H (player.ts) |
| Safe box | left 0.05, top 0.08, right 0.95, bottom 0.85 of the picture (clear of its caption and title) |
| Steadiness | reframe only when the points move over 0.06 H, checked every 400 ms; a new view glides 1800 ms, the same view again 1300 ms; a moving subject chased at 7 a second |
| Glides round her (`roundHer`) | at least 0.95 H out halfway round, lifted 0.18 H, in full only from a quarter turn |
| Hand-back of the camera | 900 ms glide |

## Cutscene cameras (`src/cinema/player.ts`, `shots.ts`, `curve.ts`)

| What | Riverheart used |
|---|---|
| `watch` | turns toward the subject by at most 35 degrees, on a critically damped spring with omega = 2000 / settleMs |
| `ride` | goes along with a moving object by a weight (its boat shot used 0.55, fix2-cinema.md) |
| `keepClear` | up to 16 tries in 0.25 H steps, never below the surface + 0.06 H |
| `keepSafe` | out of her body column from the knees (0.25 H) to the head, radius (0.32 - 0.1 t) H with a soft band of 0.14 H; above the surface + 0.06 H (soft 0.04 H) |
| `notStraightDown` | never steeper than 64 degrees, with a soft knee 8 degrees wide |
| Opening | a glide from over 12 H away becomes a cut |
| Ending | 'back' glides to the live follow pose, round her when it passes within 1.0 H level and below 1.6 H up; the follow camera settles over 400 ms |
| Holding | the last frame holds while a line plays, up to 9 s, drifting by k = 0.025 x (1 - exp(-(ms / 2200)^2)) |
| Test bars (cinema.test.ts) | above surface + 0.05 H; over 0.25 H from her axis between 0.1 H below and 1.0 H above her feet; lens 12 to 60; acceleration under 0.05 H, look turn under 2.0 degrees, turn change under 0.35, lens change under 0.6 a frame; a glide opens within 0.02 H of the start; 'back' lands within 0.01 H and 0.5 degrees |
| Films (checks/cinema/cinema.json, 2026-11-25T23:50Z, commit ad64cfe) | worst turn 1.566 degrees a frame (river-light), turn change 0.055 (hatch), jolt 0.1004 units (sunrise); real time about 60 fps, p95 17.9 to 18.8 ms, load average 3.8 to 4.8 (rerun at 8 or more) |

## The walk tool's hands (`tools/build/by-hand.mjs`, owned by build-checks)

| What | Riverheart used |
|---|---|
| Keys by the angle off the goal | under 25 degrees Up; under 70 Up and a side; under 110 a side; under 155 Down and a side; else Down; re-picked every 120 ms |
| There | within 14 units |
| Notes | 'stuck': under 1.5 units in 1500 ms with keys held; 'no-start': nothing in 4000 ms; 'held-key': at the place with a key held while the ask waited |
| After a stop | steps to a side for 1.2 s, at most twice, then walks by clicks |
| Clicks | a click that leaves her under 2 units from where she was is a miss; a missed spot isn't clicked again from there; two misses in a row: a 600 ms key out (back, then left, then right) |
| Tapping a thing | only once it moved under max(2 px, its size / 8) over 5 frames, waiting up to 600 frames |
