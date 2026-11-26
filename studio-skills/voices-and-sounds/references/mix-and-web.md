# The mix, web audio files and hearing the whole game

Evidence: Riverheart's browser build, 2026-11-24 to 11-26: `~/Code/nerdy-games/riverheart/src/audio/` (`mixer.ts`,
`cues.ts`, `preload.ts`, `sound.ts`), `tools/audio/import-audio.mjs`, the tests in `test/audio/` and `test/browser/`, and
the film listen-back (`~/ai-runs/riverheart/wed/listen-back.md`). The numbers are one game's; start from them and change
them by ear.

## Levels in, levels out

| Kind | File level | Played at (Riverheart) |
| --- | --- | --- |
| voice | -23 LUFS integrated, two-pass loudnorm, linear, -1.5 dBTP | voice bus 1.6 |
| one-shot | loudest 400 ms at -18 LUFS momentary, -1.5 dBTP | effects bus 0.9, times its cue's gain |
| bed, loop, music | -23 LUFS integrated, -1.5 dBTP | beds bus 1, times the bed's gain |

Files carry one standard level each, so the game sets every loudness with plain gains in one place.

## The mixer (Web Audio)

- Three buses: voice 1.6, effects 0.9, beds 1 (`mixer.ts` BUS_GAIN).
- Ducking whenever a voice line plays: beds glide to 0.4 (0.18 s down, 0.7 s up), effects to 0.6 (0.08 s down, 0.5 s up)
  (DUCK, EFFECTS_DUCK). The effects ducking came from the film listen-back, which heard the full-ferry horn, chime and
  cheer and the creature's chirps cover lines (fix commit 541f97a, 2026-11-24 22:27).
- A DynamicsCompressor as the last stage: threshold -3 dB, knee 3, ratio 16, attack 3 ms, release 200 ms.
- Per-sound filters where a recording needs them: footsteps through a two-stage 160 Hz high-pass (Web Audio biquads, Q
  -3.01 dB) to take out a boxy boom.
- Counting: a counted number fades out over 60 ms when the next number or a line starts (`sound.ts`): one voice at a time.

## Sounds ride on scene commands

Scenes never ask for a file. A sound rides on a command the scene already sends (`play ferry horn`), and the beds follow
the chapter. One pure table joins the two (`cues.ts`): command to `{sound, gain, delayMs, loop}`. A command with no sound
is silent; a `NOT_RECORDED` list names the sounds the script wants that have no right take yet, so the sound job has its
list. A new sound job then needs nothing from the scene writers (`~/ai-runs/riverheart/wed/notes/monday-sound.md`).

## Web copies

- Opus in .ogg, VBR, 48 kHz: voice 48 kbps, effects 96, music 128, with `-map_metadata -1 -fflags +bitexact -flags:a
  +bitexact`, so the same master always gives the same file and a re-run changes nothing in git (`import-audio.mjs`).
- Identical masters (same sha1) share one file. WAV masters stay outside the repo.
- `measure.py` measures a voice take the way this pipeline ships it (evened to -23, Opus 48 kbps).

## Loading

- Fetch everything behind the start screen, the next chapter first, and keep the bytes in memory (`preload.ts`).
  Riverheart: 457 files, about 11.4 MB, all four reading levels (the sound code doesn't know the level).
- Play could start before loading finished; on a slow link the whole set took a few seconds (`wed/done/sound.json`).
  If the game has a start screen, whether it waits is a call for the game's lead.
- Offline test: load, cut the network (`context.setOffline(true)` in Playwright), play the whole demo; no request may go
  out and every line must have its recording ready within 150 ms (`test/browser/loading.browser.test.ts`; slowest 13 ms).

## Keeping files fresh

- Stale recordings: a test that every line a play says has a recording at every voiced level, saying the line's words
  as they are now (`test/audio/voice-index.test.ts`).
- Generated level files have a `--check` that exits 1 when stale (`tools/audio/step-levels.mjs --check`; Riverheart's
  mouth cues the same way).

## The film listen-back

1. Film a play-through with the game's own sound (the `build-checks` skill covers filming).
2. `film_parts.py FILM.mp4 OUT --chapters CHAPTERS`: 960x540 parts of at most 200 s, split where chapters start, with
   `parts.txt` giving each part's place in the whole film.
3. `film_loudness.py FILM.mp4 --chapters CHAPTERS --json OUT.json`: each chapter's integrated loudness and its momentary
   10th, 50th and 95th percentiles. Riverheart's 2026-11-24 film: -16.1 LUFS overall, chapters -15.3 to -17.2.
4. A listener (Gemini through the ai-team skill, file tools only, in the parts' folder) answers the six questions in
   `prompts.md`, each finding with its time in the whole film, and ends with the top five fixes.
5. Fix what is fair to fix in one round, and write down what was fixed and what wasn't (Riverheart's "Claude's note" at
   the end of `listen-back.md`).
6. Even chapters don't mean an even mix: Riverheart's chapters were within 2 LU, yet single sounds jumped out. The film
   is where those show.

What the film found in Riverheart that no clip check had: stacked effects over speech; flat, isolated counted numbers and
a last number cut off by the next line; whispered soft lines; a villain line heard as menacing; a missing child voice on
taps; 11 seconds with only a river bed after the music stopped.

## Listening files for the user

- `listen_file.py` plain mode for lines or sounds heard one by one (each evened to -20 LUFS, the file about -16 LUFS, true
  peak at most -1.5); game mode for casting (each voice alone at the game's level, then in the game's beds with ducking
  and the limiter). The Mac's voice announces each item.
- Beside it, a .txt: what each item is, its start time, how the file plays, and what was checked, in plain words
  (Riverheart: `~/ai-runs/riverheart/wed/listen/granny-voices-3.txt`).
- For one fix, a before and an after file (Riverheart: `fix1-sound-morning-walk-before.m4a` and `-after.m4a`).
- Log the user's answer in their words; until then the work is not approved.
