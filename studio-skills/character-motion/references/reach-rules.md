# Runtime reach rules (two-bone IK over clips), as built on Riverheart's body lane

Read this when you write or fix code that moves an arm to a thing at runtime: a reach, a pinch, an open-palm
pick-up, a carry, or the face following the hand. Every rule below was committed on `lane/body` in
`~/Code/nerdy-games/.helpers/riverheart-body` (7967d17 12:36, 14a4024 13:56, 2b48d5f 16:12, final f29a4a8 18:15
on 2026-11-26, gate green), where "lane" below marks it, and merged into Riverheart's Build 5 (frozen 9f2ed23,
26 Nov 23:58; `riverheart/checks/build-5/BUILD-5.md`: "her arm reaches like a child's"). The code is `src/actors/arms.ts` (about 1,500 lines, tied to Tripo's bone names) and `src/actors/back.ts`.
The numbers are what that lane chose for its character; treat them as a worked example to measure your own
against, not as defaults.

What it fixed: the user's "grabbing things with the arm twisted upside down and backwards" (2026-11-25). The
Build 3 reach read wrist bent back 58 degrees and sideways 55 with the forearm turned 178 (upside down); after
the rules the rider and pebble reaches read elbow 22 to 112 degrees, wrist about 18, forearm 20 to 50
(`~/ai-runs/riverheart/wed/notes/body.md`).

## The frame order

Every frame: before the clips, put the bones the layer moves back to what the clips last gave them
(`restore`); play the clips; remember the pose the clips gave (`keep`); then the overlay (reach, back, look);
then untwist (`Limb.untwist`). The procedural layer always writes after the clips, so a clip never fights it,
and restoring first means last frame's IK never leaks into this frame's clip pose.

## The arm

1. **Carry the elbow's hinge from the hanging arm to the reach direction by the shortest arc**, "so her upper
   arm is not twisted to get there". Then bend the elbow one way only, about that hinge.
2. **Clamp the elbow bend** (lane, for pinches: 22 to 140 degrees) and, where the wrist goes to a point, the
   shoulder-to-wrist distance to `[|l1 - l2| + 5% of (l1 + l2), 98.5% of (l1 + l2)]` (`fold`, `bend`): an arm
   never locks straight and never folds flat.
3. **Limit the upper arm's roll about its own length** from the way it lay at bind (lane: 120 degrees one way,
   90 the other), correcting the whole arm round the line to the target in up to 3 passes; the forearm turns the
   hand the rest of the way, inside the cuff. A nearly straight arm rolls only part of that limit (lane
   2b48d5f: half, up to 25 degrees of elbow bend, all of it from 70): "a child turns her palm over with her
   forearm, not her shoulder".
4. **Cap the wrist bend** (lane: 1.4 rad; "past this the skin at the wrist folds"). Split the wrist: its twist
   turns the whole hand; its swing goes to the palm bone, "so the skin at the wrist bends with it".
5. **Pronation goes through thumb up.** The forearm's turn takes the way "that passes through thumb up (never
   round through upside down)". For open-palm reaches, count the hand's turn from half-way between thumb up and
   palm up (lane 2b48d5f: `OPEN_ABOUT`, 45 degrees), so it never flips through upside down.
6. **Fingers come down onto the thing**: the target rises on an arc of `0.12 * distance * sin(pi * k)` over the
   move (k from 0 to 1), so the hand arrives from above instead of sliding in level.
7. **A pinch** turns the forearm by how far ahead the thing is (lane: 40 to 65 degrees) with the wrist bent
   about 18: "A forearm turns about 80 degrees each way and a wrist bends about 70, so her hand is never turned
   over or bent back."
8. **Far things**: the collar turns first (lane: up to 18 degrees), then the waist, on a spring that never
   swings past (`back.ts`).
9. **Open-palm reaches** (lane 2b48d5f): the elbow hangs below the line from shoulder to wrist, a little behind
   and out to the arm's own side (`UNDER`), the way a forearm turns palm up.
10. **Untwist** the twist bones every frame after the reach (see character-rigging, step 7).

## Carry and look

- **A carried thing lies still for the first part of its move, then arcs with the fingers** (lane:
  `CARRY_WAIT` 0.3 of the move). Before the carry existed, Build 2's check saw "the riders snap into their
  seats without her hand carrying them" (`~/ai-runs/riverheart/wed/done/check2.json`).
- **The face follows what the fingers take**: 0.65 of the way round (the eyes do the rest), in over 0.3 s, back
  over 0.5 s, and it closes on a moving target like a weight on a spring with a 0.09 s lag
  (`watchAt(look, thing, seconds) = lerp(look, thing, 1 - exp(-seconds / 0.09))`; lane 14a4024).

## The lane's checks

- Arm numbers per reach with the clock stopped: reach, elbow, roll, wrist flex and side, pronation, fingers
  down, palm facing, shortfall (`tools/body/pose.mjs --scene=... --do=... --times=... --views=...`).
- 28 same-moment before and after pictures, a contact sheet and a film (`tools/body/reaches.mjs`, `proof.mjs`;
  output in `checks/body/`).
- Unit tests (`test/actors/arms.test.ts`): no glance moves over 0.5 degrees in 1/60 s; a watch never steps more
  than a fifth of the way to the thing, and never past it; `rollsBy` is half for a straight arm.
- What it did not settle: the 0.2 s a reach had to reach a rider in Build 4 ("Longer would read calmer",
  `body.md`) and the 0.65 s hold (BUILD-5.md item 6). Once the work spot was laid out (work-spots), Build 5's
  reach table showed the far riders past the bar, 8 to 10 at 96% of her arm.
