# Riverheart's work-spot code and history (evidence, read when copying a method)

Riverheart is the K-5 math game in `~/Code/nerdy-games/riverheart` (PlayCanvas in the browser; main at 87bc55b = Build 4 plus its checklist, 2026-11-26). Its character kneels at a quay and picks, carries and counts small things. Nothing here is a default for another game: the numbers are Riverheart's tuning, written down so a job can see what worked and copy the method.

## Contents
1. Where each proven piece lives
2. The reach rules on lane/body
3. The covering failure, build by build

## 1. Where each proven piece lives

Paths without `~` are inside the Riverheart repo. "Main" means Build 4; "lane/body" means `.helpers/riverheart-body` commits 7967d17, 14a4024 and ed0e6fd (gate green 2026-11-26 13:56). All three are in Build 5 (frozen at 9f2ed23, 2026-11-26 23:58), so the lane/body files below are in main now (main 0fe888a, 2026-11-27).

| Piece | File | Copy | Riverheart's own (re-tune) | Proven by |
|---|---|---|---|---|
| Things placed in the worker's frame | `src/props/quay.ts` (`BESIDE_HER`, `PICK_ROW`, `beside()`) | the method: ahead and right of the kneel spot, height from the ground | every offset | Build 4; `test/props/quay.test.ts` |
| Reach and clearance tests in that frame | `test/world/valley.test.ts` ("where she kneels") | the shape of the test | the 14.5 bar is wrong (SKILL.md Pitfall 3) | gate |
| Measured kneel numbers | `~/ai-runs/riverheart/wed/notes/characters.md`, "CORRECTION 05:50" (2026-11-25) | measure before placing | her numbers | the kneel spot moved on them |
| Touchable hit spheres and screen spots | `src/props/taps.ts` (`screenOf`, `pieceAt`, `minRadiusPx` 30), `src/stage/real-stage.ts` (`screenOf`) | engine-free idea: world sphere, projected centre and radius, nearest middle wins | the 30 px minimum | Build 4 walk and film tapped everything through it |
| Views solved from points | `src/player/camera-rig.ts` (`framePose`), `src/player/views.ts` (`FRAME_VIEWS`, `viewFor`), `src/player/player.ts` (`frameKneel`: floor = max(ground, water) + 0.06 H) | see movement-and-camera | the views' angles, boxes and distances | `test/player/views.test.ts`; Builds 3 and 4 |
| What a view frames | `src/player/on-stage.ts` (`pointsFor`, `RECHECK_MS` 400, `MOVED` 0.06, `GLIDE_MS` 1800, `AGAIN_MS` 1300, the held palm) | the list of points and the steady picture | which things each view frames | Build 4; fix2-player notes |
| Flat board faces the camera and slides clear | `src/props/slate-turn.ts` (`SLATE_TURN`: turn past 45 degrees, clear 0.9, slide up to 6 in 0.25 steps), `test/props/slate-turn.test.ts` | engine-free, small | sizes | a4aef3b; BUILD-4.md item 4 |
| Held boards stop hiding each other | `src/props/layer.ts` (`signRaises`, `raiseSigns`) | nearest first, raise each farther box past the ones in front | `SIGN_RAISE` | a4aef3b; BUILD-4.md |
| Reach by two-bone IK with limits | lane/body `src/actors/arms.ts` (`ELBOW`, `ROLL`, `MOST_BEND`, `STRAIGHTEST`, `COLLAR`, `pinch()`), `src/actors/back.ts` | the rules (section 2) | tied to her rig and bone names | lane/body's numbers and 28 before/after pairs |
| Arm numbers per staged moment | lane/body `tools/body/pose.mjs` | the measures: reach share, elbow, wrist flex and side, pronation, shortfall | its scenes and hooks | `~/ai-runs/riverheart/wed/body-work/pose/*.json` |
| Settled pictures and the spot log | `~/ai-runs/riverheart/wed/check4/scripts/settled-walk.mjs` (`settle()`, `layout()`) | settle rule and the log | the worktree path and hooks | check3 and check4 |
| Touch areas as ellipses kept apart | `src/props/apart.ts`, `test/props/apart.test.ts` (every-pixel overlap sampling, random scatters) | the method: an upright ellipse round the thing's outline as drawn plus 4 px, at least 30 px unless it would reach another, and two that would touch both shrink along the way they meet, 2 px apart | the sizes | 26ab825 (monday-lessons); Build 5's settled walks: no overlaps at 37 asks, two levels |
| Settled walk with tap areas, glows and line pictures | `~/ai-runs/riverheart/wed/build5/scripts/settled-walk.mjs` (and check5's copy) | the settle rule, `touchAreas` sampled every 2 px, the glow and the view at each line | the worktree path and hooks | Build 5 and check5 |
| Tap only once still | `tools/build/by-hand.mjs` (`heldStill`, `tapInWorld`), `tools/build/test/by-hand.test.ts` | the rule | hook names | unit test; Build 4 (c53941f) |

## 2. The reach rules on lane/body (`src/actors/arms.ts` at ed0e6fd)

| Rule | Value there | Why (its own comments) |
|---|---|---|
| Elbow bend range | 22 to 140 degrees (`ELBOW.least`, `most`) | "at `least` her arm is at its longest, past `most` it folds no further" |
| Easy reach | elbow still bent 42 degrees (`ELBOW.easy`) | "a thing she can reach with it bent `easy` she reaches with her arm alone" |
| Help from the body | collarbone up to 18 degrees (`COLLAR`), then the waist (`back.ts`) | "For a thing past that, her shoulder goes out to it first" |
| Never straight | at most 0.985 of the full length (`STRAIGHTEST`); at least the difference of the two bones plus 5% of the full length | "Her arm never goes quite straight" |
| Upper-arm roll | 120 under, 90 out (`ROLL`), counted less as the arm goes back past 130 to 160 degrees from its rest lay | "What more a reach calls for, her forearm turns her hand by, inside her cuff" |
| Wrist | at most 1.4 rad (`MOST_BEND`) | "past this the skin at the wrist folds" |
| Hand turn | through thumb up, never round through upside down | the 2026-11-25 23:05 complaint |
| Pinch | forearm 40 to 65 degrees by how far ahead, wrist about 18 (`PINCH`) | "her hand is never turned over or bent back to get to a thing" |
| Spare fingers | ring and little fingers fold into the palm (`TUCK` 55, 75, 40) | "from her right ... they hid the rider all the way to its seat" |
| Shortfall | `short` = distance from the fingertip point to the thing once the reach lands | a reach that stops short is measured, not hidden |

lane/body's measured result (`~/ai-runs/riverheart/wed/notes/body.md`, 2026-11-26): rider and pebble reaches with the elbow at 22 to 112 degrees, the wrist about 18, the forearm turned 20 to 50; Build 3 had the wrist bent back 58 and sideways 55 with the forearm turned 178. Its open item for the layout: "On Build 4's layout only pebbles 0 to 3 and 11 to 12 are inside her natural reach where she kneels."

## 3. The covering failure, build by build

| Build | Camera for the tasks | What the independent checks saw | Source |
|---|---|---|---|
| 2 (2026-11-25) | one kneeling view, high behind her | "For about 7 of 9.5 minutes the picture is one view from high behind her back, the ferry small and half hidden"; "her arm hides the slate's first numbers" | look2.1.json, check2.1.json |
| 3 (2026-11-26 morning) | low views beside her, one per kind of step | "her back and sleeve hide seven of the ten seats (only cups 4, 5 and 10 show) while the child is asked how many"; her hand "over the ferry's far row with the fingertips on a rider's cap"; the camera "swings over her left shoulder" once the seats fill | look3.1.json, check3.1.json |
| 4 (2026-11-26 13:30) | from her right, higher, her head left out of the number views | "only her boots, knees and sweater hem show at the top of the screen; her face and hands are out of the picture for minutes"; "sleeve, knee and boot ... cover seats 1 and 2 as well as 6 to 8"; "her right arm hides two more far-row seats (3 and 4)" | check4.1.json, look4.1.json, BUILD-4.md |

All `*.1.json` files are in `~/ai-runs/riverheart/wfrun/demo/out/raw/`. Each build's own report said the pieces were clear of her; the independent checks disagreed. Build 4's own settled-walk log flagged nothing under the caption (SKILL.md Pitfall 2).
