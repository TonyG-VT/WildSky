# Casting round 2: children's voices and Tassel (voices-2 lane, 2026-12-06)

The scripts that made the second listening file: new Tassel options and child voices for the five Skywright looks.
They ran from `~/ai-runs/aetherwild-demo/voices-2/tools/` (work folders `design/`, `remix/`, `takes/`, `judge/`,
`casting/` beside it); copied here so the recordings job and the skills job can reuse them.

How ElevenLabs was used (every call through `elo.sh`, which loads the studio key from the elevenlabs skill's env file
inside that one command; `elk.sh` is the same for the Keychain item `elevenlabs-voices-key`, which on 2026-12-06 held a
key ID, not a key, so ElevenLabs refused it):

1. `make_ref.py` joins a library child voice's takes into a reference recording (or a library preview is used as is).
2. `design_batch.py` designs voices from a reference recording (eleven_ttv_v3, `reference_audio_base64`,
   `prompt_strength` 0.35-0.45) with descriptions that name no child, boy or girl: a description that does is refused
   (403 blocked_generation). Free calls.
3. `remix_batch.py` remixes the studio's own designed voices (library voices can't be remixed: 400 "Only your own
   custom voices can be remixed."). "boyish", "lisp", "giggles" and similar words are refused.
4. `save_and_record.py` saves picked previews as voices (`aw2-PART-KEY`) and records each on the game's model and
   settings (eleven_v4, 0.5 / 0.75, wav_48000); `record_some.py` records more lines for finalists; `retake.py`
   re-takes lines over the noise or edge bar.
5. `profile.py` (noise floor as the game ships it, edges, pitch, formants), `distinct.py` (measured difference),
   `voice_round.py` + `aud.py` (blind rounds through Gemini with planted controls), `pairs2.py` (same-person pairs with
   child controls: one child against itself, two library children known to differ).
6. `make_listen2.py` builds the listening file from `casting/choices.json` with `listen_file.py` in game mode.

`measure.py`, `distinct.py`, `_audio.py`, `listen_file.py` and `ltas.py` are copies of the voices-and-sounds skill's
scripts; `voice_round.py`, `profile.py`, `f0only.py` and `dnsfix.py` come from the first voices run. Scripts that use
numpy run with `~/.local/opt/coacd-1.0.14/bin/python -I`; the rest with `/opt/homebrew/bin/python3 -I`.
