# Copy A: build report

Copy A is "the lesson": Rafi's roost alone, on the built pieces as stand-ins (the design, part 5). It was put
together, frozen, gated and filmed by the copy-A job (Claude Opus 5.5 on Claude helper account 1) on 2026-12-07,
between about 1:48 AM and FINISH-TIME. Nobody has played it yet: everything below was run by scripts and a player bot
in Playwright's browsers on this Mac.

## Which copy ran

| | |
|---|---|
| Copy | Copy A, branch `lane/copy-A`, commit `fd4b4350` (not merged into main; the lead merges) |
| Frozen copy | `~/ai-runs/aetherwild-demo/copy-A/frozen/copy-a-fd4b4350/site/`: 503 files, 195.4 MB, read-only; `manifest.json` beside it (fingerprint `27101f5df4b9bbc10d019ef48e5e0a5c763b93c6ebbbd08505f010048a36ebcf`), and `lane-copy-A.bundle` (the branch) |
| Built as | `AW_COPY="Copy A"`: the grown-up page names it "Copy A (fd4b4350)" |
| Engine | PlayCanvas 2.24.0, WebGPU only (Chromium: "apple metal-3"; WebKit: "apple") |
| Browsers | Playwright's Chromium (channel chromium) and WebKit, headless, on this Mac. Not the Safari app, not a touch screen, not a controller |

To open it (for the lead): `/opt/homebrew/bin/python3 -m http.server 5417 --bind 127.0.0.1 --directory ~/ai-runs/aetherwild-demo/copy-A/frozen/copy-a-fd4b4350/site`,
then `http://127.0.0.1:5417/` in Chrome. (`127.0.0.1` is a secure address, so WebGPU and the save work.)

## What is in it

- **The place:** Highwind Haven in grey at game size (the world grey box job's island), with the built pieces standing
  where the M1 roost assembly put them: the roost frame and its ten perches, Rafi's chalk board, Plum's bakery and its
  trellis, the dock and the barrel. The sky (dawn-to-day sky as code, at day), the threads of light, the far islands and
  the long grass (the grass job's, planted on the grey ground: long grass north of the roost, lawn inside the walls).
- **Who is there (all stand-ins):** the built Skywright boy, Rafi (the faces-and-feet job's stand-in: his feet, arm and
  chalk station fixed), Tassel (its runtime: tail in the wind, eyes that look and blink, the help flick and wiggle) and
  the ten built Gearlings.
- **The lesson** (packages/roost-lesson, plain code the engine can't reach), every beat of the design's part 7: Rafi's
  three counted and told on the brass bell bar; finding the seven (two up the trellis on Plum's roof, one in the barrel
  by the dock, pushed over so it rolls out, four in the long grass that follow when the child walks near) in any order;
  each homecoming counted on from the number on Rafi's board, each Gearling hopping to the perch its number names (from
  one it bumps, a double finds a gap, past ten there's no perch); the cover over the top row at five with its chalked 5;
  the count of ten and the bell of ten; the jolt and the check on the bell bar; the last two; Rafi's thanks.
- **Rafi's tally:** a mark chalked as each Gearling lands, drawn where his chalk goes (each mark read from its own clip),
  the number under it changing as his chalk lifts.
- **Tassel's help:** the lesson's whole help ladder (offers after 20 s stuck with the flick and the help-offer sound,
  then attention, the question, the key outlines, step by step, together), Tassel flying to what it shows; asking the
  way (E or the Tassel button) points Tassel toward the next group, with the grass's ripple.
- **The moves:** walk, run, jump (the plank gap jumped on a clicked route too), climbing onto ledges, the trellis up and
  down, sliding down the bank, pushing the barrel; click or tap to walk; a fall off the island's edge brings the child
  back to the last safe ground at once.
- **Saves:** the lesson's own save section at every save point (the shell's IndexedDB save), the safe spot, followers back
  where they were found on a reopen.
- **The menu and the shell:** pause, the three volumes, the Sound switch, captions on or off and bigger, full screen, back
  to safe ground, quit; the grown-up step with "Skip ahead to the roost" and the grown-up page; Ctrl + Alt + R, N, G.
- **Captions and voices:** every roost line voiced (the voices job's stand-in recordings, content/voice/STAND-IN.md) and
  captioned with each word lit; the Skywright says the child's count.
- **Sounds:** the counting chimes and the bell of ten, a landing on each perch, chalk on the board and on the canvas, the
  help offer, each Gearling's chirp, Nugget's boom, the meadow wind.
- **Copy A says what it leaves out:** under Start ("Copy A: Rafi's roost only, with stand-in models and stand-in voices.")
  and on a closing card after Rafi's thanks, with Keep exploring and Back to the title.

## What was checked, and how

| Check | What ran | Result |
|---|---|---|
| Full gate (`npm run gate`) at fd4b4350 | typecheck (3 configs), 204 Node tests, the lesson's gate (115 tests, 8 checks: routes, bots, property play, math check and cold solve), boundary, timers, words, library, slice, repo checks, build, names, 51 browser checks in Chromium and WebKit | green (browser step 187 s) |
| Copy A's browser checks (`test/browser/copy-a.browser.test.ts`, in the gate) | Chromium: the bot plays the whole lesson at 4x speed (walks skipped), WebGPU, no errors, nothing asked of any other site; the save across a reopened page (the board keeps its 3, a follower is back where it was found); WebKit: the roost draws on WebGPU and the lesson starts | 3 of 3 pass |
| The whole lesson walked (`tools/game/copy-a/play.mjs`, no skipping) | the bot walks and climbs everywhere with the real controller: the gap jumped, the barrel pushed over, the trellis climbed both ways, the long grass; every count | reached Rafi's thanks with no errors, in three group orders (roof-barrel-grass, barrel-grass-roof, grass-barrel-roof) |
| A stuck child | the bot stops in its first count-up and takes every step Tassel offers | the offer came 20 s after it stopped; attention, the question, the key outlines, step by step and together each came; the record has every step |
| The sound off | the menu's Sound switch off, the whole lesson | plays to the end; the turn-your-sound-on picture shows while it's needed; Tassel's mime on the first count-up |
| Pictures | a picture at every step of a walked play, looked at on contact sheets (`~/ai-runs/aetherwild-demo/copy-A/play/sheets-1/`) | the fixes they showed were made (the perch glow, the bells, the turf, the camera at the roost) |
| Films | FILM-TABLE | FILM-RESULT |

## What was not checked, or isn't right yet

Said plainly, for the check and look rounds and the user:

- **Nobody has played it.** No person has played Copy A or heard its sound; the user's listen and play come after the
  check and look rounds (the direction, section 9).
- **Faces.** Rafi's eyes are painted on and his mouth doesn't move; the boy's eyes don't move and he has no mouth shapes;
  Tassel's smile is fixed. The face method (real eyes, a rigged face) isn't built yet (art/3d/standins/README.md).
- **Voices are stand-ins** (the voices job's recommended picks). The story room's newer script (story-room-2, 124 lines
  changed) isn't in Copy A: its lines need recording first.
- **No music.** The town's music, the title's and the ticking that joins at ten aren't made yet.
- **The look is placeholder:** the grey box's town and colours, Tripo-made stand-in models, Copy A's own code-made
  roost pieces (plates, cover, bell bar, pull, fence, key outlines) in plain colours.
- **Built characters' known flaws** stay (their library records list them): the boy's hooked grip and his face close to
  the barrel when pushing; Gearling polish findings, Zoom's perched sail among them (not fixed here).
- **Feet** are the clips' own: no foot placement on slopes in the game yet.
- **Not tested:** the Safari app (WebKit only starts the lesson), touch (the buttons are there; no touch screen run),
  a controller (code only), the lowest quality tier, frame time and memory over 30 minutes of Copy A itself (the
  frame-time proof measured the busiest scene), a lost graphics device during Copy A (the walk-in and device proof
  covered the stage), every route (the bots played three orders and the lesson's own tests play all 368).
- **The extras** (design part 9's 1, 2, 4 and 5) are only partly in: the Gearlings' own habit clips and chirps between
  counts, the windmill's gust felt in the grass and in Tassel's tail, the sky's threads; Tassel's "just woken" questions
  and the Gearlings playing in their own ways are not.
- **The first load** FIRST-LOAD.
- **Check and look rounds** (job 17) haven't run.

## Where things are

- Code: `src/game/roost/` (the roost place), `src/actors/clips.ts` (the clip player), `src/game/index.ts` (the plug-in
  lines), `src/core/words.ts` (Copy A's words), `src/core/params.ts` (`?first=`).
- Tools: `tools/game/copy-a/` (`play.mjs` the bot runner, `bot.js` the player bot, `film.mjs` the films, `peek.mjs` a
  quick look), `tools/game/copy-a-models.mjs` (the browser copies of the models).
- Films and pictures: `~/ai-runs/aetherwild-demo/copy-A/films/` and `~/ai-runs/aetherwild-demo/copy-A/play/`.
