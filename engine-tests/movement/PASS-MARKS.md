# Engine proof 2, movement: the physics path, pass marks and time limit

> **Current controls, 12 December 2026.** The original proof is preserved below. For M3, M4, M6 and M8,
> walk or click to approach, then press Action (E) for a pull-up or to take hold of either end of a ladder.
> The bots press it at the planned ledge or ladder. Jump and the barrel push still work as before.

Written 2026-12-06 at about 04:40 EST by the proof-movement job, before any proof code, and committed on its own
so the order is on record. Nothing below changes once the proof starts; a mark found to be unfair is reported as
such, with its numbers, never quietly loosened.

What it proves (NEXT.md proof 2; the demo design's job 3): PlayCanvas 2.24.x can move the demo's child the way the
demo needs: a 0.3 m step-up, 35-degree slopes, climbing onto ledges by walking into them, the trellis, the barrel
push, click or tap to walk around obstacles, and walking, jumping and the camera on a grey-box sky-ferry deck while
it sails and lurches, with the deck-relative fix from `~/ai-runs/buildings-research/moving-walkables/`.

## The physics path (picked first)

**PlayCanvas's own ammo.js (Bullet) build, self-hosted, used for collision queries only, with our own kinematic
capsule controller; not PlayCanvas's shipped third-person controller.**

- Why ammo.js: NEXT.md says "self-hosted ammo.js, or Jolt if PlayCanvas has merged it". PlayCanvas 2.24.0 has no
  Jolt (no `jolt` anywhere in its build; checked 2026-12-06), and its physics layer is ammo only. The build used is
  the one in PlayCanvas's own repo at v2.24.0 (`examples/assets/wasm/ammo`), byte for byte the copy Riverheart's
  engine check proved (`ammo.wasm.js` SHA-256 `8481c525...e0b3`, `ammo.wasm.wasm` `de36b300...5fa8`). It exposes
  everything a kinematic controller needs: capsule sweeps (`convexSweepTest` with `ClosestConvexResultCallback`),
  contact tests with depths (`contactTest`, `ConcreteContactResultCallback`), rays, boxes, convex hulls.
- Why our own kinematic controller: the studio's research measured PlayCanvas's shipped controller (a dynamic
  capsule damped toward zero in world space) sliding 55 m off a sailing ferry and falling off it, and the
  deck-relative damping fix still drifting up to 14 cm on the ferry. The research's main recommendation is a
  "ride frame": every physics step the child is moved by exactly how the deck moved (its position and its turn),
  then walks as normal, which held within 0.4 mm (Unity) and 4.4 mm (Babylon). A kinematic controller does that
  exactly, and gives step-ups, slopes, ledges, climbing and pushing as plain rules, so the demo needs no
  simulated bodies at all.
- How it runs: the controller and the camera are engine-free modules (plain JavaScript taking numbers, asking a
  small physics adapter for sweeps, contacts and rays), run on the game clock at a fixed 1/60 s step and tested in
  Node with the same ammo build; PlayCanvas draws, reads input and hosts the page. If Babylon.js 9.34 is ever
  needed, only the adapter and the drawing change.

## Where and on what

- PlayCanvas 2.24.0 (the version the game's shell pins), in Playwright 1.64.1's Chromium launched with
  `channel: 'chromium'`, headless, on this Mac (Apple M5 Max). WebKit gets one load-and-walk run as a note for the
  Safari copy; it gates nothing here.
- The child is a capsule 1.25 m tall and 0.56 m wide (the Skywright's height; M1's bakery check's width), drawn
  as a plain grey stand-in with a mark showing which way it faces. Its clips are proof 1's work.
- The demo's own pieces, as built, through `library use`: aw-trellis 1.0.0 and aw-barrel 1.0.0, their colliders
  made from their own `.collision` nodes. The wall and roof behind the trellis are built to the trellis's own
  record (wall 0.16 m behind the rung axes, roof top 3.58088 m, roof edge 0.045 m behind the rung axes).
- Everything else is grey box made in the proof's code: a test course (steps, ramps, ledges, an obstacle course)
  and the sky-ferry (a 14 x 5 m deck with rails, steps up to a raised stern deck, a mast, crates and a walk-in
  cabin with a door), with a dock to come alongside. It is a stand-in for the world-greybox lane's ferry.
- Speeds (test choices inside the M1 kit's ranges, BOC-15, never the game's numbers): walk 0.8 m/s (about the
  Skywright walk clip's own stride), run 3.5 m/s (the kit's lowest run), and 5.0 m/s (the kit's highest) as the
  stress case; a jump of 0.80 m (the kit: 0.7 to 1.0); step-up 0.30 m; walkable slope 35 degrees; auto-mantle
  ledges 0.5 to 1.335 m (the kit's 0.5 to 1.3, up to the Skywright mantle clip's own 1.335 m ledge).
- The ferry's motions: sailing at the research's worst case (3 m/s, turning 3 degrees a second, 0.15 m heave and
  3 degrees roll at 0.2 Hz, 1.5 degrees pitch), gentle sailing (the research's gentle case), a gust lurch (an
  extra 6 degrees of roll and 0.4 m sideways in 0.4 s, settling over 2.5 s), and docking (slowing to a stop
  beside a still dock). How the real ferry moves is the user's call; these test the controller.
- "Into a solid" is measured every physics step with ammo's contact test: the deepest contact between the child's
  capsule and anything else. Game frames are 60 a second; every frame counts.

## The marks

### M0. The path itself

1. Every browser run draws on WebGPU: `device.isWebGPU` true and `deviceType` `webgpu`. A run on any other path
   fails the whole proof.
2. The ammo files are the two named above, served from the page's own files: no request to any other address,
   and no page error or console error in any run.
3. The game clock steps the physics at a fixed 1/60 s: with the clock paused nothing moves (0 m over 2 s of real
   time), and the same input script run twice gives exactly the same positions on every step.

### M1. The 0.3 m step-up (walk 0.8, run 3.5 and 5.0 m/s)

1. Up: walking straight at steps of 0.10, 0.20, 0.25 and 0.30 m, the child ends on top of every one without
   stopping: each step costs at most 0.25 s more than the same distance on flat ground.
2. Too high: steps of 0.32 m and 0.45 m stop it at their foot (0.45 m is below the auto-mantle's 0.5 m) with no
   shaking: while the key stays held for 3 s it moves less than 1 mm a frame.
3. Down: walking off 0.10 to 0.30 m steps at walk speed, the feet stay on the ground on every frame (the capsule's
   foot within 1 cm of the ground under it); at run speeds any time in the air ends within 0.3 s.
4. Smooth to the eye: on every step up or down, the drawn body's height changes by at most 6 cm in a frame at walk
   speed (12 cm at 5.0 m/s), and the camera's by at most 2 cm in a frame.

### M2. Slopes

1. Walkable: up and down ramps of 10, 20, 30 and 35 degrees, straight and at 45 degrees across, at all three
   speeds, the child reaches the far end without stopping; going down at walk and 3.5 m/s it is on the ground on
   every frame.
2. Standing still on the 35-degree ramp for 10 s, it creeps less than 1 cm.
3. Too steep: walking into ramps of 40 and 50 degrees, it climbs no more than 0.30 m up them and never stands on
   them; let go, it ends back at the foot within 3 s.
4. Not trapped: put in a V-shaped trough between two 50-degree faces, it ends at the bottom and walks out along it.

### M3. Ledges and jumping

1. Walking into ledges 0.5, 0.8, 1.0, 1.3 and 1.335 m high (with room on top), by keys or by a click on the top,
   it climbs on in one go: the climb starts within 0.25 s of touching the face, takes at most 2.4 s (the mantle
   clip's own climb takes about 2.3 s for 1.335 m), and ends with the child standing on the top.
2. No climb where there's no room: a 1.5 m wall, a 1.0 m ledge with 1.0 m of headroom over its top, a 1.0 m
   ledge 0.2 m deep, and a 1.0 m rail with a thin top: none starts a climb.
3. Clear of the ledge: during every climb the capsule is never more than 1 cm into the ledge or anything else, and
   it never moves more than 6 cm in a frame (no pop as the climb starts or ends).
4. Jumping: a standing jump rises 0.80 m (within 2 cm). Jump forgiveness (the kit's BOC-70: 0.15 s): a jump pressed
   up to 0.15 s after walking off an edge still jumps (20 of 20 tries spread over 0 to 0.15 s), and one pressed
   up to 0.15 s before landing jumps on landing (20 of 20); one pressed 0.25 s after walking off doesn't.
5. Controls answer within 1 frame: the first physics step after a key goes down moves the child, and the next drawn
   frame shows it.
6. Drops: walking off a 4 m drop, it lands on its feet and walks on.

### M4. The trellis (aw-trellis 1.0.0 as built)

1. Taking hold: walking into its face from in front (within 45 degrees of straight on), by keys or a click on it,
   takes hold within 0.3 s of touching; walking into it from the side or behind doesn't.
2. Climbing: holding up climbs at the climb clips' rate (0.42128 m per 1.4 s loop), the child's middle staying a
   fixed distance from the rung plane and on the trellis's middle line (both within 1 mm); letting go of the key
   stops it where it is, still holding on.
3. Over the top: at the top it steps off onto the roof and ends standing on it (within 1 cm of 3.58088 m), inside
   the roof's edge. Each part of the climb lasts as long as its clip (on 1.7 s, each loop 1.4 s, off the top
   7.867 s, on from the top 7.8 s, off the bottom 1.967 s), within one frame.
4. Down: on the roof, walking toward the trellis at the edge above it takes hold and climbs down, and at the bottom
   it steps off onto the ground. Walking off any other edge of the roof drops it to the ground, on its feet.
5. Clear: on every frame of the climbs up and down, the capsule is never more than 1 cm into the trellis's
   colliders, the wall or the roof.

### M5. The barrel push (aw-barrel 1.0.0 as built)

1. Starting: walking into the barrel (heading within 45 degrees of its middle) or clicking it starts the push
   within 0.3 s of touching, and the push clip's palm plane (0.309 m in front of the child's middle, 0.82 m up)
   stays on the barrel's drawn surface within 1 cm while pushing.
2. Moving: the barrel moves the way the child faces at the push speed (test choice: 0.6 m/s), stays upright with
   its foot on the ground within 1 cm, and is never more than 1 cm into anything; neither is the child.
3. Blocked: pushed into a wall, the barrel stops within 2 cm of it without going in, the child stops too, and while
   the key stays held for 3 s neither moves more than 1 mm a frame.
4. Steering: pushed 3 m out along a lane between walls, turned and pushed 3 m back, it follows the child's facing.
5. Letting go: when the key is let go or the child walks away, the push ends and the barrel stays exactly where it
   stopped.

### M6. Click or tap to walk around obstacles (an obstacle course: walls, crates, a U-shaped dead end, a 1.0 m
gap, a 0.3 m step, a ramp, a fenced pen)

1. 30 clicks on seeded random spots of reachable ground, each walked from where the last ended: every one is
   reached (the child stops within 0.1 m of it, or of the nearest spot the body fits), never stopping on the way
   (never less than 0.2 m of progress in 1.5 s while walking), each in at most its path's length over the walk
   speed plus 3 s.
2. A click inside the U-shaped dead end from outside it: the child walks round into it.
3. A click inside the fenced pen or on top of a 2 m block: it walks to the nearest spot it can reach and stops
   there without shuffling (no move over 1 cm after it stops).
4. The mouse: a press that moves under 12 px is a click and walks; a drag turns the camera and doesn't walk. Touch
   (Chrome's touch mode): a tap walks, 10 of 10.
5. A click on the trellis or the barrel walks to it and starts the climb or the push; a click on a ledge's top walks
   to it and climbs on.

### M7. The moving ferry deck

1. Standing still: 60 s on the deck sailing at the worst case, the child drifts at most 1 cm against the deck,
   stays within 1 cm of the deck's surface, is on the deck on every frame, and turns with the deck (its facing
   within 0.5 degrees of where it started, measured on the deck). Through a gust lurch: at most 2 cm.
2. Walking: a key walk and a click walk across the sailing deck follow, on the deck, the path the same walk takes
   on a still deck, within 2 cm at every moment; a spot clicked on the deck is reached on the deck though the deck
   has moved meanwhile; up the deck's steps and in and out of the cabin's door while it sails, the capsule is never
   more than 1 cm into anything and never stuck.
3. Jumping: a standing jump on the sailing deck lands within 3 cm of its take-off spot, on the deck; a running
   jump lands within 5 cm of where the same jump lands on a still deck; with the gust lurching the deck during the
   jump, within 5 cm too.
4. The camera, placed in the deck's frame with a level horizon: its roll is 0 (within 0.1 degree) on every frame;
   standing still, the child stays within 3 degrees of the picture's middle; its turn and its jolts stay within
   the studio's camera bars (`camera-motion.mjs`: under 2 degrees of turn and under 0.05 of the child's height of
   jolt a frame); it is never inside the cabin's walls or roof (at least 0.1 m clear), and at least 30% of the
   child is in view, unhidden, on 99.5% of frames, inside the cabin included.
5. Drawn against simulated: drawing at 144 frames a second with physics at 60, the drawn child slips against the
   drawn deck by at most 1 mm from one drawn frame to the next.
6. Docking: once docked the deck is still, and walking from the deck onto the dock and back has no move over 6 cm
   in a frame.
7. A safe spot on the deck: the return to the last safe spot (stored as the deck and a spot on it) puts the child
   on the sailing deck at that spot, within 1 cm, wherever the deck has gone.

### M8. Never through a solid, never trapped, cost

1. On every physics step of every run above, the capsule is never more than 1 cm into any solid, moving ones
   included, and no run ends stuck.
2. A bot reaches every named spot on the course and the ferry with the move each needs (walk, step, slope, climb
   onto a ledge, the trellis, the push, the deck), one after another from the start.
3. Cost: the controller, camera and physics queries take at most 1.0 ms of CPU a frame at the 95th percentile on
   the sailing ferry, and the frame takes 17 ms or less on 95% of frames, at 1920 x 1080. A miss is rerun once when
   `vm.loadavg` is under 8.

## Films (shown to the user, so the build-checks shake check applies)

At 1920 x 1080, frame-stepped from the game clock at 60 frames a second, each passing `shake.py` (24 frames a
second or more, jitter 0.3% of the width a frame or less, 2 reversals a second or fewer, no repeated frames):

1. steps and slopes;
2. ledges and jumps;
3. the trellis, up and down;
4. the barrel;
5. click to walk round the obstacle course;
6. the ferry: standing, walking, the cabin, jumping, the lurch and docking.

## The verdict, and the time limit

- **Time limit: 12 hours of working time from this file's commit** (about 16:45 EST on 2026-12-06 if the job is
  never stopped; time stopped by an account limit doesn't count).
- **PASS** only if every mark above passes on WebGPU within the time limit, with the films made.
- **FAIL** otherwise, naming each mark missed with its numbers, and for each, whose fault it is: the engine's
  (PlayCanvas with its ammo build can't do it: this is what sends the lead to Babylon.js 9.34) or the proof's own
  code or test choice (fixable in our code on PlayCanvas, which doesn't by itself fail the engine).
