# Engine proofs 3 and 4: walking in from a cold cache, and lost graphics devices — pass marks and time limits

Written 2026-12-06 at about 23:15 EST by the proof-walkin-device job, before any proof code, and committed on its
own so the order is on record. Nothing below changes once the proofs start; a mark found to be unfair is reported
as such, with its numbers, never quietly loosened.

What they prove (NEXT.md proofs 3 and 4; the demo design's job 4, "proof-walkin-and-device"):

- **Proof 3.** Walking into Plum's bakery from a cold cache with no visible stall, and a shader warm-up plan for the
  demo's two walk-in places (the ferry's cabin and the bakery).
- **Proof 4.** Three lost graphics devices in each browser (while Gearlings follow, during the chimes, while
  loading), each recovering at a safe spot, rebuilding what the graphics chip drew, with one self-started reload
  that restores the game when an in-place recovery can't.

## Where and on what

- **Engine:** PlayCanvas 2.24.0, the version the game pins, on WebGPU only. Any run where `device.isWebGPU` is false
  fails the whole proof.
- **Browsers:** Playwright 1.64.1's Chromium, launched with `channel: 'chromium'` so WebGPU has a real adapter (the
  job's "Chrome on this Mac"), and Playwright's WebKit (Safari's engine). The real Safari app can't be driven here
  (its remote automation was dropped from the plan); that is said in the results, not hidden.
- **The game's own code** wherever the game has it: `src/stage/` (boot, the loading cover, the shader warm-up, the
  lost-device watch, the frames on the game clock) and the game clock (rh-game-clock 1.0.0). What the proofs add
  for the game (the recovery steps and the walk-in warm-up) is written as game code in `src/stage/`, with its own
  tests, so the proof runs what the game will run.
- **The demo's own pieces**, through `library use`, as built (stand-ins until their look is approved): aw-bakery
  1.0.0 (the walk-in: its room, hinged door and glass), aw-world-haven-ground 1.0.0, aw-skywright 1.0.0 walking on
  its own walk clip, four built Gearlings walking on their own move clips, aw-roost-frame 1.0.0 and aw-perch 1.0.0
  (ten perches), aw-sounds-chimes 1.0.1, aw-env-sky 1.0.0. The ferry's cabin isn't built yet: it gets the same
  check on a grey-box cabin, a stand-in for the world-greybox lane's.
- **The picture:** no look is approved, so the proof page uses a stand-in set of the features a lit 3D game turns
  on, because each feature adds shaders the warm-up must cover: an HDR camera frame (4x multisampling, bloom, tone
  mapping), a sun with cascaded shadows, image light from aw-env-sky, two lamps inside the bakery (clustered omni
  lights), the bakery's glowing materials and glass. Indoors, as the direction says, the camera comes closer and
  higher and the walls between it and the child fade, and the room's light changes; each of those is a new shader
  state that a cold first sight would build.
- **A cold cache, the same way in both browsers:** a fresh browser and profile each run, Chromium's shader disk
  cache off (`--disable-gpu-shader-disk-cache`), and every shader salted: a value unique to that page load is
  written into every WGSL entry point, so nothing can come from macOS's Metal shader cache, which otherwise makes a
  second run warm even with a fresh profile (the walk-in research, `~/ai-runs/buildings-research/engine-walk-in/`,
  2026-10-30 to 11-02). The shared Metal cache folders are not emptied, because other jobs' browsers use them.
- **Measured inside the page:** every frame's time (from `requestAnimationFrame`), every shader module and render
  pipeline the page creates with the time it was made (wrapping `GPUDevice.createShaderModule` and
  `createRenderPipeline`), the game clock, and the load average beside every run (`sysctl -n vm.loadavg`).
- **Losing the device for real:** in Chromium, CDP `Browser.crashGpuProcess` (the GPU process is killed, as when the
  graphics driver resets). In WebKit, the GPU process belonging to the proof's own browser is killed by its
  process id (never by name; only a process this job started). If WebKit's page never sees a lost device from
  that, it is reported as a finding with its evidence, and WebKit's marks are not counted as passed.
- **Load:** other jobs share this Mac. A speed mark that fails is run once more when `sysctl -n vm.loadavg` is under
  8 before it is called a fail (the job's rule). Heavy browser runs go one at a time.

## Proof 3: walking into the bakery from a cold cache

The route (the same in every run): the child starts 12 m out in front of the bakery with its outside in view,
walks to the door at walking pace, the door swings open as it comes, it walks in, round the room past the oven,
the counter and the shelves, and back out into the yard. The room is hidden while the child is outside (a
walk-in's inside isn't drawn from the street) and shown as the door opens; indoors the roof over the camera is
hidden, the walls between the camera and the child fade, and the room's light state is set; outside again, all
of it goes back.

### W0. The setup

1. Every run draws on WebGPU (`device.isWebGPU` true, `deviceType` `webgpu`).
2. No request to any other address, no page error, no console error in any run.
3. The salt reached every shader: salted modules = modules created, in every run.

### W1. The trap: the measure must see a stall when there is one

1. **The control run** is the same route, cold, with the warm-up drawing only what the start of the route shows
   (the outside and the child; nothing of the room, and none of the indoor states). In Chromium it must build
   render pipelines after the cover has lifted, and show at least one frame over 100 ms at the door. If it
   doesn't, the cache wasn't cold or the place is too light to stall, and W2 can't be called a pass: reported,
   not passed. Three control runs.

### W2. The plan: no visible stall

With the warm-up plan behind the loading cover, cold, in Chromium, three runs:

1. **Nothing built in play:** 0 render pipelines and 0 shader modules created from the moment the cover lifts to
   the end of the route. Any that are must each be named and explained, and then the mark is missed.
2. **No visible stall:** no frame over 33.4 ms on the whole route (no two missed refreshes in a row at 60 Hz).
3. **Steady:** over the route, 95% of frames under 17 ms and 99% under 20 ms (the gate table's frame-rate numbers).
4. **The time behind the cover** (from the page's first script to the cover lifting) is measured and reported for
   the plan and the control, with no limit (the user: "Keep measuring the wait").

### W3. The second walk-in

1. The same check on the grey-box ferry cabin, cold, in Chromium, walking from the deck into the cabin and out:
   W2.1 and W2.2 hold. (The real cabin gets this check when it is built: the plan says how.)

### W4. WebKit (Safari's engine)

1. The plan's route, cold, in Playwright's WebKit, two runs: 0 render pipelines and 0 shader modules created after
   the cover lifts. Frame times are reported with a note: headless WebKit's frame timing isn't trusted for
   smoothness at large sizes (the playcanvas-web skill, pitfall 17), so W2.2 and W2.3 are not judged there.

### W5. The plan itself

1. A written warm-up plan for both walk-ins (`WARMUP-PLAN.md` here): what is drawn behind which cover, in which
   states, how to add a place, and the command that checks it cold. The check command runs again on any walk-in
   (the bakery today, the cabin when it lands) and can join the nightly runs, because warm runs hide shader stalls
   (NEXT.md).

## Proof 4: lost graphics devices

Three moments, each first in its own fresh browser, in each browser:

- **Gearlings following:** four Gearlings following the walking child in a line, each on its own move clip.
- **The chimes:** a count from 4 to 10 on the ten perches, each landing chimed and its perch lit, the tally and its
  number drawn on a board, then the low bell of ten; the loss comes between chimes 6 and 7, as the sixth
  Gearling's perch is being saved.
- **Loading:** the loss comes while the page is loading behind the cover, during the shader warm-up.

Each loss must come back like this:

### D1. In place

1. The events are exactly `devicelost` then `devicerestored`, and the picture is drawing again within 15 s of the
   loss.
2. **Nothing happens unseen:** the game clock doesn't move from the loss until the picture is back (the same step
   and time), and no chime, landing or step starts while the picture is down.
3. **The same attempt, nothing lost or repeated:** the child, each follower and each perch are where they were at
   the loss (within 1 mm, the same clip time); the chimes heard over the whole count are exactly 4, 5, 6, 7, 8, 9,
   10 and the bell, each once and in order; the tally and its number match the perches lit on every frame,
   before, during and after the recovery; each Gearling that perched is in the save.
4. **The picture comes back right:** after recovery, a picture taken at a set game time matches the same picture
   from a run with no loss: mean change under 0.5 of 255 and under 0.2% of pixels changed by more than 8 (the
   playcanvas-web skill's recovery bars). That includes what the graphics chip drew itself (a sky the proof draws
   on the GPU once at load) and the board's tally, which come back black or empty unless they are made again.
5. **No stall when it comes back:** the shaders the new device needs are built behind the cover, raised for the
   loss; from the moment the picture is in view again, no frame over 33.4 ms for 5 s.
6. **The same size:** the drawing size and pixel ratio after recovery equal those before it.
7. **While loading:** the load finishes, the cover lifts only once the picture is right (D1.4), and the game says
   ready once.

### D2. Three in a row, and the self-started reload

1. In one session in each browser, three losses at least 20 s apart, one in each moment (loading, Gearlings
   following, the chimes). Each either recovers in place as D1 says, or, when the browser can't restore the device
   (`devicerestorefailed`, or no `devicerestored` within 10 s), the game reloads itself once and opens at its last
   save: the child at the last safe spot, every perched Gearling still perched, followers back where they were
   found (the save rule). A save in flight finishes before the reload. At most one self-started reload in the
   session.
2. If a second restore fails after the reload, the game shows its plain graphics message with Try again, never a
   frozen or black picture with no message; and if the browser itself refuses WebGPU (no adapter even in a new
   page), that is reported as the browser's limit, with its evidence.
3. **The reload path on its own, in the game:** the built game, with the restore made to fail on purpose (no
   adapter after the loss) and made to hang (no answer for over 10 s), each reloads itself exactly once and opens
   at its last save; a third case, where the restore fails again after the reload, shows the plain message with
   Try again. Chromium and WebKit.

## Time limits

From this file's commit, less any time the job is stopped by a usage limit or a restart of the Mac:

- **Proof 3:** 8 hours.
- **Proof 4:** 10 hours.

The two run side by side inside one job. A proof that misses its limit says so, with what was finished.

## What a fail means

Neither proof decides the engine: the direction moves to Babylon.js only if the character or movement proof fails.
A fail here comes to the lead with its numbers and the options it found (for proof 3, for example, covering the door
moment, or building pipelines ahead with `createRenderPipelineAsync`, which PlayCanvas 2.24 doesn't use).
