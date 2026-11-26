# Casting a cast whose voices are different people

Evidence: Riverheart's three casting jobs for one voice, 2026-11-25 to 11-26: granny-voice (the six voices the user called
"the same voice"), granny-voice-b (five that passed every check; the user picked "Voice 5"), granny-voice-c (every line
recorded in that voice). Their notes are in `~/ai-runs/riverheart/wed/notes/` and `wed/done/`. Who the characters are and
what they must sound like are the user's words, never this file's.

## 1. Before searching

Copy the user's words for each voice into the job. If the job needs a quality they never named (an age, an accent, how
warm), ask them, with a recommendation. Name the lines every candidate will say: the character's real lines, three short
ones of different kinds (a statement, a question, a soft line) worked in Riverheart.

## 2. Library voices

- Page the whole shared library for the kind of voice needed: `el voices get_shared --page-size 100 --page N` with its
  filters, plus search words (free calls; `~/ai-runs/riverheart/wed/granny-voice-b/tools/fetch_library.py`). Riverheart
  paged all 7,157 female voices, plus the 524 tagged old and 70 search words, for 313 candidates.
- A library voice records by its id in text-to-speech: no add step (`tts2.py` recorded 46 library voices this way).
- Skip voices with a custom rate (`fiat_rate` set): they may cost money (granny-voice-b notes).
- Measure the previews before recording anything: 1,124 previews were profiled, 306 were clean and full-range, and none of
  those was heard clearly over 70. Library voices sound younger than their tags.
- Audio isolation doesn't rescue a noisy voice: it lifted a take only from -64 to -74 dB (granny-voice-b notes).
- A library voice is a real person's voice: the one Riverheart cast is a professional clone whose listing gives a notice
  period of 730 days. Read ElevenLabs' terms before a long-lived game depends on one.

## 3. Designed voices

- Design: `el text-to-voice design --voice-description "D" --model-id eleven_ttv_v3 --text "<the character's real lines>"
  --output-format pcm_48000 --format json` returns three previews (`granny-voice-b/tools/design.py`). Save the one you
  pick: `el text-to-voice create --generated-voice-id ID --voice-name NAME --voice-description "D" --format json`
  (`save_design.py`). Name saved voices with a project prefix and delete none without asking (64 saved, none deleted).
- Write every description as a different person: pitch, texture, pace, manner and region. granny-voice-b wrote 59, plus 9
  remixes of earlier ones; four of the five finalists came from them. The first recast's 20 descriptions differed only in
  wording (`~/ai-runs/riverheart/wed/granny-voice/designs/d1.json` to `d20.json`) and gave one voice.
- Measure all three previews: preview 1 was clean (-78 dB or less as shipped) in 61 of 66 calls, previews 2 and 3 in 10
  and 14 (`~/ai-runs/riverheart/wed/granny-voice-b/designs/profile.jsonl`).
- Some design and remix calls were refused with `403 blocked_generation`; they worked on retry or after rewording.
- The finalists' descriptions all ended with a sentence like "Perfect audio quality: a clean, close studio recording with
  no background noise; any roughness is in her voice, not in the recording." They measured -81 to -86 dB. It was never
  compared without that sentence.
- Instant Voice Cloning a design's clean preview (`make_ivc.py`) was refused: the studio key lacks `voices_write`.

## 4. Record every candidate in the game's model

Same lines, the game's model and settings (Riverheart: eleven_v4, stability 0.5, similarity 0.75, wav_48000, one request
per line; `tts2.py`). Judge only these recordings. In eleven_v4 the designed voices sounded higher and plainer than their
previews; 17 of them were also recorded in eleven_v3 (closer to the previews, but word ends cut off and noise added) and
in eleven_multilingual_v2 (younger) (`~/ai-runs/riverheart/wed/listen/granny-voices-3.txt`).

## 5. Measure before listening

- `measure.py --floor-max BAR` on every line: the floor as the game ships it (evened to the game's voice loudness, encoded
  to its Opus bitrate). Riverheart's bar: -78 dB on every line (a clean reference voice measured -82; the finalists -81
  to -86; the recording the user called "a bad audio recording" -68 to -73).
- `ltas.py` against a voice you know is clean, recorded the same way. That bad recording measured -60 dB at 4-6 kHz; the
  finalists -7.9 to -27.8.
- A listener asked about character fit doesn't hear these: Gemini ranked that bad recording first and called it "crystal
  clear" (`~/ai-runs/riverheart/voice-judge/granny2/legend.json`).

## 6. Different people: numbers and ears

`distinct.py` measures each voice's pitch (autocorrelation, 70-500 Hz), formants (LPC order 18) and 12 MFCCs (40 mel
bands, 60-7600 Hz, at 16 kHz) over voiced frames, fits one Gaussian per voice, and gives every pair a symmetric KL
distance. It also leaves each line out in turn and checks that the remaining lines still match every voice to itself.

- Bar: every pair at least 2.5, and the match right on every line. Calibrated on one baseline: nine library women
  recorded with three lines in eleven_v4 (closest pair 2.55, 27 of 27 matched). Two takes of one voice: 0.17-0.31. The six
  voices the user called the same: 0.37-1.71, 14 of 18. Untested for men, children, other lines, models or languages.
- The baseline: voices you know are different people, recorded the same way as the candidates (same model, settings and
  lines), passed with `--base DIR:VOICE,...`. The script then reports the baseline's own closest pair, so you can see
  whether the bar fits.
- Then `voice_judge.py same`: every pair, both orders, "Be strict: if they could pass for one person, say same." Passing
  `distinct.py` isn't enough: in eleven_v4, Gemini took many designed pairs for one woman, and some voices that stood out
  were still taken for one of the finalists. The five finalists: 0 "same" in 20 answers.
- Choosing N voices from many candidates: search the combinations that pass every check, then sort them by the quality
  the user named (`granny-voice-b/tools/setsearch.py`; its `clean()` checks the floors of lines 1 and 3 and the median, so a
  -76 dB middle line passed; use `max(floors) <= bar`).

## 7. A quality the user named, against an anchor

`voice_judge.py anchor --anchor NAME=FILE`: each candidate next to one reference voice, both orders x two seeds, the
question in `--ask` (Riverheart's: "Which woman sounds older? Judge only by how old each voice sounds."). Count wins. The
five finalists won 3 or 4 of 4 against the voice then in the game. Absolute estimates are useless: the same file was heard
as 75 in one round and "a 55-60 announcer" in another (`wed/done/granny-voice.json`), and a one-file "said or read" flag
marked everything "read" (granny-voice-b notes).

## 8. The listening file the user chooses from

`listen_file.py` in game mode: for each voice, a spoken label, its lines alone at the game's voice level, then the same
lines inside the game's beds at the character's spot, with the ducking and an emulated limiter. Read the bed levels from
the game's own code, not from memory (Riverheart: `granny-voice-b/tools/mix-at-quay.mjs`). Keep the two most alike voices
apart in the order. Beside it, a .txt with each voice's start times and, in plain words, what was checked and what each
voice is (Riverheart's `wed/listen/granny-voices-3.txt`). Log the user's answer in their words.

## 9. Game-mode plan for listen_file.py

```json
{"sayVoice": "Samantha",
 "game": {"clipLufs": -23, "clipOpusKbps": 48, "voiceGain": 1.6,
          "beds": [{"file": "bed1.ogg", "gain": 0.32}, {"file": "bed2.ogg", "gain": 0.7}],
          "duck": {"gain": 0.4, "down": 0.18, "up": 0.7}},
 "steps": [{"say": "Voice one.", "label": "voice 1"},
           {"alone": ["v1.line1.wav", "v1.line2.wav"]},
           {"mix": ["v1.line1.wav", "v1.line2.wav"]},
           {"gap": 1.5}]}
```
The defaults and every key are in the script's header. The gains above are an example: take the game's own.
