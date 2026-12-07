# Engine proofs 3 and 4: the verdict

Proof job `proof-walkin-device`, 2026-12-06 and 07. Pass marks and time limits: `PASS-MARKS.md`, committed first
(3eea468, 23:11 EST). Every run drew on WebGPU (PlayCanvas 2.24.0, `device.isWebGPU` true; Chromium "apple metal-3",
WebKit "apple") in Playwright 1.64.1's Chromium (channel `chromium`) or WebKit, asked nothing of any other address,
and every shader was salted cold. The numbers come from `out/proof/*.json` and `out/proof-three/*.json` (the runs of
00:58 to 01:35 EST; `node report.mjs out/proof out/proof-three` prints the tables); the evidence copy is in
`~/ai-runs/aetherwild-demo/run/proof-walkin-device/`. Time limits: proof 3 by 07:11, proof 4 by 09:11; both
finished by 01:45 (the last gate), inside them.

## In one line

**Proof 3, walking in from a cold cache: pass.** With the warm-up plan, walking cold into Plum's bakery and into the
grey-box ferry cabin built no pipeline in play and the slowest frame was 16.8 ms (Chromium, three runs each); without
it, the same walks froze for 0.48 to 1.05 s, so the measure sees a stall when there is one.

**Proof 4, lost graphics devices: pass where the browser allows it, and every loss ends at a safe spot.** In Chromium a
loss comes back in place (the picture identical to before, the clock and every position unchanged, the count neither
skipping nor repeating). WebKit never gives a page its graphics back after its GPU process dies, so every WebKit loss
opens the page again at the last save, with nothing lost or repeated. By the letter of the marks, three miss
(below): each is a browser's own limit, measured, and the game's code now handles each one.

## Proof 3: walking into the bakery from a cold cache

| Mark | Result | Numbers |
|---|---|---|
| W0.1 WebGPU | pass | every run `isWebGPU` true |
| W0.2 Nothing outside, no errors | pass | no request to another address, no page or console error in any run |
| W0.3 The salt reached every shader | pass | salted modules = modules made in every run (118 to 138) |
| W1.1 The trap (control, Chromium, 3 runs) | pass | 24 pipelines and 48 modules built after the cover in each; slowest frames 483, 517 and 500 ms at the door, 6 frames over 100 ms each |
| W2.1 Nothing built in play (plan, Chromium, 3 runs) | pass | 0 pipelines and 0 modules after the cover, in all three |
| W2.2 No visible stall | pass | slowest frame 16.8 ms in all three (2,725 frames each, about 45 s), none over 33.4 ms |
| W2.3 Steady | pass | 100% of frames under 17 ms and under 20 ms (p95 16.7 to 16.8, p99 16.8) |
| W2.4 The wait behind the cover | measured | plan 8.3 to 8.4 s, control 4.6 to 4.7 s (Chromium); WebKit plan 11.4 to 11.8 s, control 7.0 s; load average 8 to 16 |
| W3.1 The cabin (plan, Chromium, 3 runs) | pass | 0 pipelines after the cover, slowest frame 16.8 ms in each; its control built 31 and froze for 1,050 ms |
| W4.1 WebKit (plan, 2 runs) | pass | 0 pipelines and 0 modules after the cover in both; frames reported, not judged (one run paced itself at 30 a second, slowest 36 ms; the other 19 ms); WebKit's control built 24 and froze for 780 ms |
| W5.1 The plan | done | `WARMUP-PLAN.md`: everything warmed behind the first cover; each walk-in rehearsed in two states (walls whole, walls faded) with the child and the Gearlings standing in the room; the cold check command |

What the warm-up must draw, found by the trap: the room's own meshes; the lamps' light and shadows with every mesh in
their reach (the child's skinned body included: until the child stood in the room during the rehearsal, its lamp
shadow was still built at the door, 83 to 95 ms); the faded walls; and the room seen from the street through the open
door with the walls whole (a different set of shadow shaders from the faded room).

## Proof 4: lost graphics devices

How each browser behaved (measured here first, `experiments/`; then on the proof page):

- **Chrome (Playwright's Chromium):** the first GPU crash in a page comes back in place: PlayCanvas fires
  `devicelost`, then `devicerestored` 60 to 240 ms later. A second crash in a short while can't: Chrome then refuses
  the site's graphics to every page the site opens itself for about two minutes (between 118 and 124 s here; a
  reload started from the browser's own button works at once), so PlayCanvas fires `devicerestorefailed`. A third
  crash turns Chrome's graphics off for the whole browser until it restarts (no new page got WebGPU for 4 minutes).
- **WebKit (Safari's engine):** when its GPU process dies, the page's device reports the reason "destroyed", which
  PlayCanvas 2.24 takes for its own `destroy()`: it fires nothing and then throws on every draw. The page never gets
  an adapter again (10 s and more); the page opened again gets one every time.

| Mark | Chromium | WebKit |
|---|---|---|
| D1.1 Back in place within 15 s | pass: `devicelost` then `devicerestored` every time; picture back in 0.97 to 10.5 s (the device in under 0.25 s; the rest is every shader built again behind the cover, 0.6 to 9.6 s, with the shader disk cache off as in all cold runs) | **missed (WebKit's limit)**: no restore is possible; the page opens again at the save in 4.8 to 7.1 s |
| D1.2 Nothing happens unseen | pass: the game clock the same at the loss and at the release in every run; no chime, landing or step while held | the page stops at once and opens again at the save |
| D1.3 The same attempt, nothing lost or repeated | pass: child and four followers within 0 mm, same clip time; chimes heard 4, 5, 6, 7, 8, 9, 10 and the bell, each once, in order; tally = perches on all 824 to 943 frames; every perch saved | pass at the save: chimes 4, 5, 6 before and 7, 8, 9, 10, bell after (the save had 6 home); the child on its last safe spot; the followers back where they were found (the save rule) |
| D1.4 The picture comes back right | pass: after recovery the picture is identical to before the loss (0 of 2,073,600 pixels changed) while following, during the count and after a loss while loading (against a load with no loss). The planted fault (the GPU-drawn sky not made again) fails it: 97.9% of pixels changed, the sky black | not applicable (no in-place recovery) |
| D1.5 No stall when it comes back | pass: slowest frame 16.8 ms in the 5 s after the cover lifts, every run | - |
| D1.6 The same size | pass: 1920 x 1080 at pixel ratio 1, before and after | - |
| D1.7 While loading | pass: the load finished, the cover lifted once, the start view identical to a load with no loss | pass: opened again and ready in 7.1 s |
| D2.1 Three in a row | loading: in place (7.3 s); following, 25 s later: Chrome's block, so the page opened itself again after 1.5 s, still blocked, and showed the message 4.9 s after the loss; its watch opened the page again after a minute, and again when Chrome let go: play back at the save 95 s after the message (the child by its last safe spot, the four Gearlings where they were found); the count, at 191 s: the third crash turned Chrome's graphics off: the message, its watch reopening once a minute up to four times in a row, then waiting for a person | loading: opened again (8.5 s); following, within a minute of that: the message, then back by itself at the save after 63 s; the count: opened again (5.0 s), and the count finished at ten |
| D2.1 "at most one self-started reload in the session" | **missed as written** (three reloads, each needed) | **missed as written** (one per loss: WebKit allows nothing else) |
| D2.2 The message, never a frozen picture | pass: after the third crash the plain graphics message with Try again; the browser's limit shown (no new page got WebGPU for the 4 minutes asked) | pass (the second loss's message) |
| D2.3 The reload path in the built game | pass: `test/browser/device-loss.browser.test.ts`, 4 checks in the gate: a refused restore and a hung one (10 s) each open the page once and go straight back to the saved place with the same player; a loss soon after shows the graphics message with Try again and no reload loop; WebKit's GPU process killed opens the page at the saved place | |

**The marks that miss, and why.**

1. **D1.1 in WebKit.** The mark expected an in-place restore in each browser; WebKit makes one impossible (no adapter
   for the page after its GPU process dies, measured: `experiments/webkit-probe.mjs`). Every WebKit loss goes the
   reload way, and the reload marks (D1.3 at the save, D2) pass.
2. **D2.1's "at most one self-started reload in the session".** Written before the browsers were measured, it
   assumed most losses come back in place. They can't: WebKit needs a reload for every loss, and Chrome blocks a site
   that reopens itself for about two minutes after a second crash. The game's rule instead: a reload for each loss
   that can't come back in place, except a loss within a minute of the last reload, which shows the plain message;
   the message watches for the graphics and opens the page again when they come back, or once after a minute (a
   fresh WebKit page always got them), at most four reopenings in a row (`src/page/gpu-reopen.ts`).
3. **"Mid-save."** The sixth perch's save was stored within 1 to 2 ms of starting, 285 ms before the loss: a loss
   can't be landed inside a 1 ms write from outside the page. The save is IndexedDB, which doesn't use the
   graphics chip; every perch's save was stored in every run, before and after a loss.

## What the game now has (`src/`)

- `src/core/device-plan.ts`: the plan, engine-free (13 tests in Node): hold the picture and the clock while the device
  is down; restore and release; open the page again when a restore fails, hangs for 10 s, or can't happen (WebKit);
  the message instead within a minute of its own reload.
- `src/stage/device-recovery.ts`: listens to PlayCanvas's three events, to the GPU device's own `lost` promise (the
  "destroyed" WebKit case PlayCanvas ignores, where it also stops drawing at once), and runs the 10 s watchdog on the
  engine's own frame tick (which keeps ticking while the device is lost), with no timer of its own.
- `src/page/gpu-reopen.ts`: the reopening: a 1.5 s wait before it (Chrome's GPU process restarting), asking again on
  the page opened again, the message's watch; the timer lint allows this one file (`gate.json`).
- `src/main.ts` (a few lines): the recovery wired in (the clock paused with the reason "device", a cover raised, the
  whole warm-up run again behind it, then released); a page opened again goes straight back to the saved place; the
  first warm-up runs again if a loss came while it ran; `__game.deviceRecovery` for checks.
- `src/stage/walkin-warmup.ts` and `stage.warmStates()`: the walk-in rehearsals, run by the stage's warm-up.

## Not checked

- **The real Safari and Google Chrome apps.** Playwright's WebKit and Chromium stand in. Real Chrome keeps its own
  shader disk cache, so its re-warm after a loss should be shorter than the cold 0.6 to 9.6 s measured here.
- **A loss in a hidden tab, on battery, or on another machine.**
- **The real ferry, the town's other buildings and the approved look**: each adds rehearsal states (WARMUP-PLAN.md).
- **Sound across a reload**: a page opened again has to wait for the next tap or key before it can play sound (the
  browsers' rule); the chimes here were logged, not listened to.
