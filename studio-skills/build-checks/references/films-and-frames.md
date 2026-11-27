# Films, frames and sheets: how they were made and judged

Read this when a job has to film a build, or judge a film. Everything here was proven on Riverheart (a 3D browser game on PlayCanvas) between 2026-11-24 and 2026-11-26. The method is general; the file paths are Riverheart's, as examples. `R` is `~/Code/nerdy-games/riverheart`, `W` is `~/ai-runs/riverheart/wed`.

## Contents
1. Which film for which question
2. Frame-stepped film through the game's hooks
3. Frame-stepped film with Playwright's clock
4. Talking check: pictures on the game clock with each sound laid in
5. The whole build in real time, with sound and chapters
6. Pulling frames to judge a film
7. Contact sheets
8. What a film can't prove

## 1. Which film for which question

| Question | Film | Why |
|---|---|---|
| Is this camera move or cutscene smooth, frame by frame? | Frame-stepped (2 or 3) | Every picture is exactly 1/60 s of game time, whatever the Mac is doing, so a jolt in the film is a jolt in the game |
| When do things happen in a cutscene, and with what sound? | Real time (5), or pictures stopped on a moment at game speed | A film stepped by hand skips the spoken line and the motion acted with it, so its moments come early (section 2) |
| Do mouths and sounds line up? | Talking check (4) | Each sound is laid in at the game time it started, so a gap between "heard" and "mouth open" is real |
| What does a person see and hear playing the build straight through? | Real time with sound (5) | It plays by hand at a person's pace, with the page's own sound, and lists which cutscenes the game itself played |
| Is it fast enough? | None: the speed probe | A 30 fps screencast can't show 60 fps or a one-frame stall (section 8) |

## 2. Frame-stepped film through the game's hooks

Riverheart's `R/tools/cinema/film.mjs` (README beside it), proven on Build 2's seven cutscenes (BUILD-2.md, "Cutscenes", 2026-11-25).

1. Set the game's speed to 0 through the hooks (`__game.speed(0)`), so game time moves only when the film moves it.
2. For each frame: take a picture of the canvas, then move game time on by exactly 1000/60 ms (the cutscene hook's `advance`).
3. Pipe the pictures into ffmpeg at 60 fps (H.264, see section 5's encode line).
4. From the camera's pose at each frame, write the most turn per frame and the biggest jolt (change of turn) to a JSON file beside the film. Build 2's seven cutscenes: at most 0.9 to 1.6 degrees of turn per frame.
5. Then play each again at normal speed and time the real frames with the hooks' `sample(seconds)`, writing the Mac's load average beside them: rerun when it was 8 or more.

**What it can't show: timing and sound.** Stepping the clock by hand skips a cutscene's spoken line and the clip acted with it, so its beats come early: in Riverheart's characters lane a throw came at 3.9 s in the stepped film against about 7.2 s at game speed (`W/notes/monday-characters.md`, 26 Nov; the lead's list, `~/ai-runs/riverheart/studio/skills-after-build5.md`). Use a stepped film for how smooth the camera and motion are, and judge when things happen and what is heard only from a real-time film (section 5) or the game's own clock.

It needs the game to expose a cutscene hook (Riverheart's `cinemaCheck` in `R/src/cinema/check.ts`: prepare, length, play, running, advance, pose, errors). It plays each cutscene alone, so it can't tell whether the game itself ever plays one: only a played-through walk or film can (Riverheart's Ten Splash never played in the game while its own film was fine, `W/notes/fix1-tools.md`, 2026-11-25).

## 3. Frame-stepped film with Playwright's clock

Proven on Riverheart's walk film, `R/checks/walk/README.md` and `W/walk-work/film.mjs` (2026-11-25): 12.7 s at 60 fps, "every picture moves the game on by exactly 16.67 ms (checked on the first ten)". No game hook beyond the speed is needed.

```js
await page.clock.install();                     // before the page loads
await page.goto(url);
// ... get to the moment to film ...
const wall = await page.evaluate(() => Date.now());
await page.clock.pauseAt(wall + 50);            // from here the page moves only when a frame is run
const FRAME = 16;                               // one animation frame of 16 ms
await page.evaluate((s) => window.__game.speed(s), 1000 / 60 / FRAME);   // so each frame is 1/60 s of game time
for (let n = 0; n < frames; n++) {
    await page.clock.runFor(FRAME);
    await page.screenshot({ path: `frames/${String(n).padStart(5, '0')}.jpg`, type: 'jpeg', quality: 90 });
}
```
Then `ffmpeg -framerate 60 -i frames/%05d.jpg -c:v libx264 -pix_fmt yuv420p walk.mp4`. Check the first ten frames' game times (`__game.now()`) step by 16.67 ms before trusting the film. Its launch used `args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist', '--use-angle=metal']` with `channel: 'chromium'`.

## 4. Talking check

Riverheart's `R/checks/actors/README.md` ("Mouths", 2026-11-25): one picture per 1/30 s of the game clock on a test page with `&still=1` (the clock moves only when the check steps it), and each sound laid into the film at the game time the game started it. The README's table lists, for each line, when it is heard and when the mouth is open (for example heard 0.47 to 1.83 s, mouth open 0.53 to 1.53 s). Lip sync shows up as a number, not an impression. Making the mouth shapes themselves is the character-motion skill's work; this film is how a check proves them.

## 5. The whole build in real time, with sound and chapters

Riverheart's `R/tools/film/` (README, `filmer.mjs`, `page-film.mjs`, `encode.mjs`, `frames.mjs`), proven on Builds 2, 3 and 4 (films of 9:22, 10:28 and 10:30, each with sound, every answer by hand, no page errors: the BUILD-N.md reports).

**Warm up first.** Open the page once and jump through every chapter (Riverheart waited 1,200 ms in each), so every shader is built. Then record on a fresh page, so the film has no first-show stalls. The film is about what a person sees, not about load speed; the speed probe measures stalls.

**What the recording page hides.** An init script hides the tester's own panels (Riverheart: the presenter panel). It also hides an empty card: the first Build 2 film showed "an empty dark bar over every caption" because the film hid the presenter's line but not its card (BUILD-2.md line 17; fixed in commit 694bd84 with `.rh-card[data-asking="false"] { display: none !important; }`). Look at the first minute of every new film before handing it on.

**Sound.** The init script patches `AudioNode.prototype.connect`: whatever connects to an AudioContext's destination is also connected to a `MediaStreamAudioDestinationNode`, recorded with `MediaRecorder` (`audio/webm;codecs=opus`, 160 kbps) and handed to Node in pieces through `page.exposeFunction`. Each track's start is noted so it can be lined up with the picture. Tracks whose loudest moment is under -70 dB (ffmpeg's `volumedetect`) are left out. A film with no sound track says so in its JSON; that is a finding, not a pass.

**Picture.** Chrome DevTools Protocol `Page.startScreencast` (`format: 'jpeg', quality: 90, maxWidth: 1920, maxHeight: 1080, everyNthFrame: 1`). Screencast frames come at uneven times, so a ticker writes a steady 30 fps: for every 1/30 s it writes the newest frame, repeating one when none came (`Ticker` in `frames.mjs`).

**Encode** (`encode.mjs`):
```
ffmpeg -f image2pipe -framerate 30 -c:v mjpeg -i - \
  -vf scale=1920:1080:flags=lanczos:in_range=full:out_range=limited,format=yuv420p -color_range tv \
  -c:v libx264 -preset medium -crf 18 -r 30 -movflags +faststart picture.mp4
```
`in_range=full:out_range=limited` matters: screencast JPEGs are full range and players expect limited range, so without it blacks and whites come out wrong. When the ffmpeg has no libx264, `-c:v h264_videotoolbox -b:v 12M` instead.

**Mix and finish:** each sound track is shifted to its start (`adelay=delays=MS:all=1`, or `atrim` for a negative offset), the tracks are mixed with `amix=inputs=N:normalize=0,apad` (`normalize=0` keeps each track's level), and the last pass copies the picture: `-map 0:v -map [sound] -c:v copy -c:a aac -b:a 192k -t SECONDS -movflags +faststart`.

**Pacing like a person.** It waits before answering: 1,500 ms for a button, 2,000 ms for a pick, 2,500 ms for a math answer (divided by the game speed). If nothing new happens for `max(5000, 60000 / speed)` ms it moves on through the chapter menu, and the JSON lists that chapter as moved on from. It stops at 45 minutes. It answers with the same hands as the by-hand walk (tapping only once a thing holds still), and lists any answer it had to give through the hooks under hand problems.

**Outputs:** the film, `chapters.txt` ("m:ss Title", one line per chapter), a still 3 s into each chapter, and `film.json` (each chapter's start, the cutscenes the game played with their film times, the walks and their problems, the sound tracks, ffprobe's view, any errors).

Its exit code says only that the film was made and the path finished; a cutscene that never played or a walking problem goes in its summary. So read the summary, and run the by-hand walk, which does fail on them.

## 6. Pulling frames to judge a film

`scripts/frames.py` (made from the look jobs' `W/look3/frame.sh`, `seq.sh`, `quad.sh` and check3's `scripts/sheet.sh`, which judged Builds 3 and 4, 2026-11-26):

```bash
F=~/.claude/skills/build-checks/scripts/frames.py
/opt/homebrew/bin/python3 -I $F info  build.mp4                       # length, size, fps, sound or not
/opt/homebrew/bin/python3 -I $F frame build.mp4 2:43.5 f.jpg [--crop 640:360:1280:0]
/opt/homebrew/bin/python3 -I $F burst build.mp4 1:23 2 frames/         # every frame of 2 s, to step through
/opt/homebrew/bin/python3 -I $F strip build.mp4 2:42 4 4 strip.jpg     # 16 frames, 4 a second, in one picture
/opt/homebrew/bin/python3 -I $F grid  four.jpg a.jpg b.jpg c.jpg d.jpg --cols 2 --cell 960:540
```

- **Watch at full speed first, then frame by frame** at the moments that matter: the look jobs' brief was "Watch the build's film at full speed and frame by frame (ffmpeg can pull frames), not only the stills" (`~/ai-runs/riverheart/demo/demo.js`, lookPrompt).
- **A strip is the evidence for a claim about motion.** "She walks through the boulder at 2:44" is settled by a strip of 2:42 to 2:46 at 4 or 8 frames a second, not by one still. `strip` prints each cell's film time, because this ffmpeg has no `drawtext` to write it on the picture.
- **Crop to judge small things.** Crop in film pixels (`w:h:x:y`, the film is 1920x1080) before scaling, so a small piece keeps its detail.
- **The grid's cells keep each picture's shape** (letterboxed in black), so mixed sizes line up.
- **Ask for no more frames than cells:** `strip` says so when DUR x FPS is more than the grid holds, because ffmpeg's tile filter silently drops the rest.
- **A whole chapter in one picture** (Build 5): `ffmpeg -ss T -t D -i FILM -vf "fps=1/2,scale=480:270,tile=4x4" -frames:v 1 sheet.jpg`, one frame every 2 s, 32 s a sheet.
- **ffmpeg's habits here** (Build 5 and its lanes, 26 Nov): with `hstack` or `xstack` label the output `[o]` and `-map "[o]"`, or it writes no stream; ffmpeg 9 wants `-fps_mode vfr`, not `-vsync`; this Mac's Python has no PIL, so crop and tile with ffmpeg itself.
- **Read the film's sound levels when nobody can listen:** `ffmpeg -i FILM -af volumedetect -f null -` for the loudest and mean level, and `astats` per half second for where it runs hot (Build 5: within 1.5 dB of full scale in 76 half-second spots). It says how loud, never how good.

Measuring light and colour in a frame (mean colour of a patch, luma per region, contrast) belongs to the look-and-light skill; Riverheart's `W/look4/rgb.mjs`, `W/visual-bar/work/gray.mjs` and `R/checks/build-4/light/measure.mjs` are its starting points.

## 7. Contact sheets

`scripts/contact_sheet.mjs` is the studio's one contact-sheet maker (Hey Doodle's `sheet.mjs` paging and filter, plus Riverheart's JPEG input, title and tidy captions; why in SKILL.md, Scripts).

```bash
cd <a folder whose node_modules has playwright>   # or pass --playwright DIR
node ~/.claude/skills/build-checks/scripts/contact_sheet.mjs PICTURES --out SHEETS --cols 4 --rows 3 --title "Build 4, every ask"
```
- Name pictures plainly with a number first (`07-first-ask--choices.png`): the name is the caption, and the number keeps the order.
- Keep a sheet to about 12 pictures (`--cols 4 --rows 3`) when an AI will read it: one sheet of 72 pictures is shrunk until nothing reads.
- A sheet is for finding which full-size picture to open, not for judging fine detail.

## 8. What a film can't prove

- **Smoothness at 60 fps:** "The film holds 30 pictures a second, so it can't prove 60" (`W/visual-bar.md`, How to check). The speed probe does that.
- **That the game plays a cutscene:** a cutscene film plays it alone. Read the game's own play log in a played-through run.
- **Fine sound problems:** a film carries the sound, but nobody listened to Builds 2 to 5 ("Nobody has listened", in each BUILD-N.md). Listening is a person's job, or the voices-and-sounds skill's checks.
