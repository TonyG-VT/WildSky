# Engine proof 1, characters: pass marks and time limit

Written 2026-12-06 at 04:30 EST by the proof-characters job, before any proof code, and committed on its own so
the order is on record. Nothing below changes once the proof starts; a mark found to be unfair is reported as
such, with its numbers, never quietly loosened.

What it proves (NEXT.md proof 1; the demo design's job 2): PlayCanvas 2.24.x can carry the demo's built
characters, the Skywright (1.25 m) and Rafi (1.10 m), on their 82-joint rigs on WebGPU, with feet planted on
slopes, hands meeting the trellis rungs and the barrel within the contact rules, the mantle's root motion, and
clips shared by both rigs.

## Where and on what

- PlayCanvas 2.24.0 (the version the game's shell pins), meshoptimizer 1.3.0, in Playwright 1.64.1's Chromium
  launched with `channel: 'chromium'`, headless, on this Mac (Apple M5 Max). WebKit gets one load-and-play run
  (P1.1 and P1.2 only), as a note for the Safari copy; it gates nothing here.
- The files as built, copied in with `library use`: aw-skywright 1.0.0 (`skywright.glb`, 22 clips), aw-rafi
  1.0.0 (`rafi.glb`, 23 clips), aw-trellis 1.0.0, aw-barrel 1.0.0. Nothing in them is fixed for the proof.
- The ground, slopes, ledges, wall and roof are made in the proof's own code at the sizes the clips and the
  trellis spec give (the ledge top 1.335 m with its lip 0.45 m ahead; the wall 0.16 m behind the rung axes,
  the roof top 3.58088 m, the coping 0.045 m behind the rungs).
- Everything is measured in the engine: joint positions come from the engine's own nodes after its own
  evaluator and the proof's runtime IK, and skin positions are skinned from the engine's bone matrices with the
  file's own weights, the same sums the GPU does (P1.4 proves the two agree).
- "Planted" (a foot bearing weight) is read from each clip as authored, on flat ground: the foot's lowest sole
  point within 4 mm of its lowest in that clip and moving under 0.15 m/s against the ground. A clip's own
  contact list is used where it has one (the climb's `contacts_json` held windows).
- Game frames are 60 a second; every measured frame counts.

## The marks

### P1. The 82-joint rigs on WebGPU (both characters)

1. Every run draws on WebGPU: `device.isWebGPU` true and `deviceType` `webgpu`. A run on any other path fails
   the whole proof, whatever else it shows.
2. Both files load whole: one skinned mesh each, 82 bones bound, every clip (22 and 23) binding all 246 of its
   curves, and no page error or console error.
3. Faithful playback: on every 1/30 s frame of every clip of both files, the engine's joint world positions are
   within 0.1 mm, and its joint rotations within 0.05 degrees, of a reference evaluator written from the glTF
   2.0 spec that reads the file's own keys.
4. The GPU draws what the bones say: for 6 poses of each character, the drawn silhouette at 1920 x 1080 and the
   silhouette of a copy skinned on the CPU from the same bone matrices overlap with IoU 0.995 or more.
5. Cost: 20 characters (10 of each), each playing its own clip, at 1920 x 1080 on WebGPU: animation and skin
   palette updates take 2.0 ms of CPU a frame or less (95th percentile), and the frame takes 17 ms or less on 95%
   of frames (the frame-rate gate's own 95%). GPU ms recorded. A miss is rerun once when `vm.loadavg` is under 8.

### P2. Feet planted on slopes (both characters; each one's own idle and walk)

Ground: flat, then slopes of 10, 20, 30 and 35 degrees (35 is the walkable limit the M1 kit tuned to); standing
facing up, down and across each; walking up, down and across each, the character moved at its walk's own
stride speed.

1. Contact: on every planted frame, the planted boot's lowest sole point is between 2 mm into and 5 mm above the
   ground under it, and no part of either boot is ever more than 2 mm into the ground (the gate's 2 mm).
2. Flat on the slope: on slopes up to 30 degrees, a planted sole lies within 4 degrees of the ground's slope
   (heel and toe both down). At 35 degrees the ankle may reach its limit (below), and then the ball of the foot
   carries the weight, as a real foot does; that is reported, and mark 1 still holds.
3. No slide: a planted foot's sole point moves no more than 1% of the character's height in the world over its
   whole stance (12.5 mm for the Skywright, 11 mm for Rafi): the studio's walk-check bar.
4. Natural limits: the proof's foot placement adds at most 30 degrees of pitch and 25 degrees of roll to a
   foot, never straightens a leg past 0.995 of its length, and keeps each knee pointing within 45 degrees of
   the clip's own knee direction.
5. No pops: no leg joint turns more than 20 degrees from one frame to the next, and the hips' drop changes by at
   most 1.5 cm a frame (the studio's "no jumps" bar is 20 degrees a frame).

### P3. Hands meeting the trellis rungs (the Skywright's six climb clips on the game's trellis, aw-trellis)

The chain the game plays: `climb_on_bottom`, `climb_up` five times, `climb_off_top`, then `climb_on_top`,
`climb_down` five times, `climb_off_bottom`, the engine moving the character 0.42128 m a loop.

1. Grip: on every held frame of a hand (the clip's own `contacts_json` held windows), no skin of that hand is
   more than 1 mm inside its rung, and the palm and each of the five fingers has skin within 3 mm of the rung
   (the gate's contact rule: "fingers and palm within 3 mm of a gripped surface, never more than 1 mm inside it").
2. Clear: on every frame, no skin of the character is more than 2 mm inside a rung, a rail, the wall or the roof.
3. No drift: across the five loops up and down, the worst grip numbers of mark 1 change by under 0.5 mm from the
   first loop to the last (the engine's rise per loop puts the hands back on the right rungs).
4. No pop at a join: at every join between clips and every loop seam, no skin point moves more than 20 mm more
   in that frame than in the frames on either side (round 8b's own join bar was 20 mm).

### P4. Hands meeting the barrel (the push, on aw-barrel)

The Skywright with its own `push`, and Rafi with the Skywright's `push` shared to him (P6), each pushing the
barrel 3 m over flat ground; the engine places the palms on the barrel's curved face each frame.

1. Contact: on every frame from the hands' arrival (at most 0.3 s after the push starts) to the end, no skin of
   either hand is more than 1 mm inside the barrel's drawn surface, and the palm and each of the five fingers of
   each hand has skin within 3 mm of it.
2. Clear: no other skin is more than 2 mm inside the barrel on any frame.
3. Planted on the barrel: each palm's centre (the PalmSocket) stays within 10 mm of where it landed, in the
   barrel's own frame, while the barrel moves.
4. Natural arms: each elbow bends between 5 and 150 degrees, points down or out (never up past level or
   backward through the body), and the arm's solve never asks more than 0.98 of the arm's length.
5. The push's feet meet P2's marks 1 and 3 on the flat ground.

### P5. The mantle's root motion (the Skywright's `mantle` onto its 1.335 m ledge; Rafi's shared mantle onto the
same ledge scaled by his hip height)

1. Lossless: while it plays, the engine moves the character's root by the clip's own travel (the hips' ground
   track), and every joint's world position stays within 1 mm of the clip played as authored at the start spot.
2. No pop at the hand-over: when `mantle` ends and `idle` begins on the ledge top (a 0.2 s cross-fade), no joint
   moves more than 2 cm more in a frame than the larger of its moves in the frames on either side, and the
   planted feet slide no more than 1% of the height over the fade.
3. On top: the feet end on the ledge top within P2's mark 1 (2 mm into to 5 mm above).
4. Clear of the ledge: no skin more than 2 mm inside the ledge block on any frame; while a palm is planted on the
   ledge top (the clip's own planted windows), it lies within 3 mm of the top and never more than 1 mm into it.

### P6. Clips shared by both rigs

Every body clip of each character played on the other through one retarget step in the engine (rotations moved
from one rig's rest pose to the other's, each bone's rest direction matched, the hips' travel scaled by the ratio
of their hip heights); the 8 hand poses shared through a finger mask.

1. Plays: all 14 of the Skywright's body clips play on Rafi and all 15 of Rafi's on the Skywright, every curve
   bound, nothing frozen.
2. Own bones: on every frame, every joint's distance from its parent stays the target's own within 0.1 mm.
3. Same motion: on every frame, before any IK, each limb and spine bone of the target points within 1 degree of
   the same bone of the source playing the same clip at the same moment.
4. Same contacts: Rafi on the Skywright's walk, idle and push, and the Skywright on Rafi's walk and idle, meet
   P2's marks 1, 3, 4 and 5 on flat ground, and Rafi's shared push meets P4.
5. Hand poses: each of the 8 hand poses, through a one-hand finger mask over the shared idle, moves only that
   hand's 15 finger joints on both rigs.

## Films (shown to the user, so the build-checks shake check applies)

At 1920 x 1080, frame-stepped from the game clock, each passing `shake.py` (24 frames a second or more, jitter
0.3% of the width a frame or less, 2 reversals a second or fewer, no repeated frames):

1. both rigs playing their clips side by side (P1);
2. walking and standing on the slopes, with the feet close up (P2);
3. the climb up and down the trellis, side and three-quarter (P3);
4. both pushing the barrel (P4);
5. both mantling (P5);
6. the same clips on both rigs side by side (P6).

## The verdict, and the time limit

- **Time limit: 12 hours of working time from this file's commit** (about 16:30 EST on 2026-12-06 if the job is
  never stopped; time stopped by an account limit doesn't count).
- **PASS** only if every mark above passes on WebGPU within the time limit, with the films made.
- **FAIL** otherwise, naming each mark missed with its numbers, and for each, whose fault it is: the engine's
  (PlayCanvas can't do it: this is what sends the lead to Babylon.js 9.34) or the file's (the engine reproduces
  the authored clip or model faithfully and the fault is in it: that goes to the lane that owns the file, and
  doesn't by itself fail the engine). A mark failed by the file only is reported as "engine: pass, file: fail".
