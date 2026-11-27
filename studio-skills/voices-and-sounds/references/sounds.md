# Sound effects, creature sounds, footsteps, ambience and music

Evidence: Riverheart's sound lanes, 2026-11-24 to 11-26 (`~/ai-runs/riverheart/wed/notes/sound.md`, `sound2.md`,
`sound3.md`, `fix1-sound.md`, `monday-sound.md`; tools and takes in `~/ai-runs/riverheart/content/sfx/`, with every
prompt and its history in `sfx-list.json`). Which sounds a game has, and what they must sound like, are the user's call.

## Making takes

- `el text-to-sound-effects convert --text "P" --model-id eleven_text_to_sound_v3 --output-format wav_48000
  --prompt-influence I --duration-seconds S --output clips/<id>/take<k>.wav [--loop true]`, with a `take<k>.json` beside
  each take (prompt, model, seconds, loop, influence, round) (`tools/ripple2.py`). Riverheart used influence 0.4 to 0.6 for
  ambience, 0.5 for one-shots and 0.7 for the creature remakes.
- Keep every take and its record; the finished sound records which take it came from and why (`manifest.json`).
- A take made with `--loop true` shipped as a loop with only a level change (the river bed); nobody reported a seam.

## Prompt lessons

1. **Naming the source pulls its stock sound.** Prompts for a baby dragon "cute like a kitten crossed with a little
   songbird", "a tiny kitten purring" and "a kitten ... mew" gave cats: "Dragon sound effects are often big-cat sounds
   pitched up, so 'dragon' pulled the same way" (`tools/ripple2.py`). The remake named a small bird instead, and the user
   heard "the dragon sounds like a bird now" (2026-11-25 00:52). A stand-in is a name too.
2. **A "no X" list doesn't keep X out.** Prompts ending "No wind howl, no thunder, no growl." gave "a harsh, distorted
   monster" in every take, and "not thunder, not scary" gave "deep, menacing rumbles"; rewritten to describe only what
   the sound is, they came back right (`sfx-list.json` stormking.rise, .sink, .blow; `voice-judge/sound2-new1`).
   Riverheart read this as the list pulling toward what it forbids. That was never tested alone: the plates prompt that
   worked (lesson 4) still ended "no wind, no whoosh, no storm".
3. **Style words pull stock effects.** "A comic cartoon sound: a tuba ..." and "A playful cartoon slide whistle ... a
   classic children's cartoon sound effect" were picked blind as the best takes, and the user called them "absolutely
   corny and horrible" (2026-11-25 00:52).
4. **Anything in the description can take over.** Plates in "A breezy whoosh of wind ..." (3 takes), then with "a light
   airy swish as they go round" (4 takes), came back as a roaring storm wind every time, although both prompts said "no
   storm"; "Only the wooden sounds" fixed it (`sfx-list.json` plates.whirl).
5. **Small things come back big.** A tiny lamp lighting came back as "a fireball or furnace whoosh"
   (`voice-judge/monday-r1`); a thumb-high village's chatter as full-size grown-ups indoors (sound3). Give the size and
   the distance.
6. **Some sounds no prompt gives.** 14 "sniff" tries all sounded like a grown-up's nose; made-to-order sleepy chirps were
   heard as wide awake and sleep loops as groans or jug-glugging (`tools/ripple2_layer.py`). Make these in code.
7. **Music builds up unless the plan forbids it.** "no build-up" in a prompt still built up and ended, and a glockenspiel
   grew into a tune over talking. A composition plan of four 16 s sections, each with `negative_styles` (glockenspiel,
   bells, lead melody, drums, build-up, crescendo, ending cadence, fade out, new instruments entering) and
   `context_adherence` high, gave the takes that shipped (`plans/music.lesson.plan2.json`). Music from `pcm_48000` came
   back stereo: wrap it with `ffmpeg -f s16le -ar 48000 -ac 2 -i take.pcm take.wav`.

## Blind rounds for sounds (`blind_round.py sounds`)

- Two kinds. **Rate**: per take, the questions in the plan, and the best take per sound. **Classify**: one answer per
  file from a list, plus "does anything in it sound even a little like X", with nothing about what the sound is for.
- The plan's questions come from what the user said. Riverheart's, as evidence of the form only: rate asked "natural"
  (sounds like a real recording of that thing), "cheesy" (cartoonish, over the top, fake, a cheap stock effect) and
  "fits" (right for the world described), keeping natural, not cheesy and fitting, after the user called the villain
  sounds corny; classify offered cat, person, storm, creature and other, keeping "creature" with nothing cat-like, after
  the user heard cats.
- Controls: the takes the user rejected, in every batch. Riverheart's were heard as bad 78 times in 80 (the cat takes as
  cats 58 of 60, the corny ones as cheesy 20 of 20), so a pass meant something. A batch whose controls pass is void.
- The answer list must name every family the user wouldn't accept. Riverheart's "creature" option said "for example a
  baby bird", the stand-in the prompts had used, so bird sounds passed and the user rejected them.
- Copies at a steady level (loops by RMS to -26 dBFS, short sounds by peak to -3 dBFS, never over -1 dBFS), random
  names, batches of 15 or fewer, all batches at once (`tools/sound3_judge.py`, `ripple2_judge.py`).
- Compare sound with sound: in a video A/B Gemini picked whichever clip played first; sound-only A/Bs in both orders
  agreed (`wed/notes/fix1-sound.md`).

## Sounds made in code

From the creature's own picked sounds, so it stays the same creature (`tools/ripple2_layer.py`, sound2, 2026-11-24/25):
a tape-style slowdown (lower and slower together) makes a chirp drowsy; small soft bubbles at the pace of slow breaths
sound like a little water creature asleep; a gate silences the low hum between chirps. Judge each blind like any take:
the finished creature sounds passed 12 of 14 in the final blind check (the two that failed were remade).

## Finishing (`finish_sfx.py`)

| Kind | Edit | Level |
| --- | --- | --- |
| one-shot | `--trim` when it must start with its cue: cut what is quieter than 45 dB under the peak, keep 8 ms before and 60 ms after, 4 ms fade in, 30 ms fade out | loudest 400 ms at -18 LUFS momentary |
| bed | none (a `--loop true` take, or a bed that doesn't loop) | -23 LUFS integrated |
| ambience loop | cut each loud stretch out (`--cut A-B`, 0.4 s equal-power crossfade centred on the cut), then the last 0.25 s crossfaded into the first | -23 LUFS integrated |
| music loop | kept from 4 s in to before any closing fade, the last 4 s crossfaded into the 4 s before the start | -23 LUFS integrated |

Every gain is capped at -1.5 dBTP true peak; a capped take ends under its target (Riverheart's river bed: -28.8 LUFS), so
set its level by ear in the mix. Riverheart's cuts, read from the take's level a quarter second at a time: the leaves'
gusts (20 dB over their rustle every 20 s, cut 3.7-13.05 s) and the evening birds' one loud close whistle (24.9-27.8 s).

## Footsteps

- Make short walks per surface, take the walk's steady hiss out, then cut single steps: each starts 30 ms before its
  first sound and ends 60 ms after it dies away (38 dB under its peak, or back to the walk's quiet), or 25 ms before the
  next step, with raised-cosine edges (`tools/sound3_steps.py`). Cut with the hiss in, the steps were heard as
  "synthesized noise bursts"; done this way they were heard as natural on all four surfaces (sound3).
- Play a different step each time a foot lands, never the same twice in a row, a touch higher or lower and louder or
  softer; two calls within 0.12 s make one step. Time them to the walk clip's footfalls, measured (Riverheart's walk clip
  had four footfalls a loop, not two, and the first times measured were about 0.1 s early).
- Level the steps of one surface together, measured through the filter the game plays them through (Riverheart: the
  loudest 400 ms, K-weighted, through a 160 Hz two-stage high-pass; `~/Code/nerdy-games/riverheart/tools/audio/step-levels.mjs`,
  whose `--check` exits 1 when its levels file is stale).
- Found in fix1-sound (2026-11-26): grass takes carried a 30-80 Hz boom heard as boxy (the 160 Hz high-pass fixed it);
  takes of one ground were up to 8 dB apart; every dirt-path take was heard as gravel, so the path borrowed the grass's
  soft pats; takes heard as clops, knocks or hiss were left out. Blind before/after: 4 of 5 answers preferred the new
  steps.

## Ambience

- Cut a loud gust or call out (above); never ride the level: a level-rider dipped to silence around each gust and call
  (`voice-judge/sound3-r5b`).
- Judge loops at the levels the game plays them, not alone at one loudness (alone they sounded harsh). Then mix a
  "postcard" of each place at the levels the game computes and listen (Riverheart: `tools/sound3_postcards.py` with
  `~/Code/nerdy-games/riverheart/tools/audio/valley-mix.mjs`; six places heard as "really being there").
- If the game has a fallback level for when its world isn't loaded, test it against the near level: Riverheart's left
  the evening birds about 14 dB too loud until a test held every fallback under 0.6 of its near level.
- Match the size of the source: tiny villagers must sound tiny.

## Not proven yet

A sound for each feeling and action of a character, new versions of sounds the user rejected, soft-dirt and wading
steps, and the monday-sound lane's methods (four different takes for things landing together, mixes of each moment judged
blind, a Chromium check of every sound command; commit b457aa6, merged in Build 5 but not yet heard by a person): see SKILL.md, To try.
