# The roost's sounds: tools

Made by the roost-sounds lane of Aetherwild's demo (2026-12-06 to 07): chalk on Rafi's board, a Gearling landing on its
perch, each Gearling family's moving sound and Tassel's help offer, which must not sound like a counting chime. The
finished files are in `audio/game/roost/` (with `README.md`, `cues.json` and `finish-record.json`), their ElevenLabs takes
and prompts in `audio/source/elevenlabs/sfx/roost/`, and the working folder with every take, round and verdict is
`~/ai-runs/aetherwild-demo/sounds/` (only on the studio Mac).

Python: `~/.local/opt/coacd-1.0.14/bin/python -I` for anything that imports numpy or scipy, `/opt/homebrew/bin/python3 -I`
for the rest. ffmpeg from `/opt/homebrew/bin`. The voices-and-sounds skill's `blind_round.py`, `_audio.py` and
`listen_file.py` are used from `~/.claude/skills/voices-and-sounds/scripts/`.

| Tool | What it does |
|---|---|
| `elk.sh` + `sfx.py` | ElevenLabs sound-effect takes from a jobs file (`eleven_text_to_sound_v3`, `wav_48000`), each with a `.json` record (prompt, seconds, loop, influence, cost); a take on disk is never made again. `elk.sh` loads the studio key inside its own subshell only. `elk.sh sub` reads the credits. |
| `dnsfix.py` | Falls back to `/usr/bin/host` when the Mac's resolver fails (voices-2's, 2026-12-06). |
| `measure_takes.py` | Length, peak, start and end, edges, noise floor, tonality, energy bands and stereo width of each take, before anyone listens. |
| `help_chime.py` | Code-made help-offer candidates and the test-only hollow-chime stand-in (the counting chime's bar, damped and muffled). |
| `make_controls.py` | Known-bad controls made from real takes (a click, hiss, a hard clip). Round 1's quiet click went unheard: make faults that are plainly audible (`plans_r2.py`'s hum, a long hard clip). |
| `make_pairs.py` | The "is it like a counting chime?" round: each help candidate right after a counting chime and after the hollow stand-in; controls are second sounds of the same kind. |
| `plans_r1.py` .. `plans_r7.py` | Each round's blind plans (`blind_round.py sounds`): the questions (natural, cheesy, fits, clean; for the help offer also like_count and error), what each sound is for, and the controls, under neutral names. |
| `cut_events.py` | Cuts single events (a footstep, a rock, a hop) out of a take of several, the voices-and-sounds footstep way. |
| `finish_roost.py` | Finishes picked takes: mono (a loop may stay stereo), cut to the moment (chalk strokes to Rafi's 0.30 and 0.34 s strokes), high-pass and low-pass, seamless loops, the skill's levels, each family evened to its median. Writes `finish-record.json`. |
| `float_code.py` | A float loop made in code (heard as synthetic hiss in round 5; kept as a record, not used). |
| `cue_table.py` | The cue table (`cues.json`): which event plays which sound, when, at what gain, pitch and level spread. |
| `make_scenes.py` | Plays the finished sounds the way the game would (random picks, small pitch and level changes, the landing moment with the counting chimes, the help offer after a chime) for blind rounds and the listening file. |
| `listen_plan.py` | The user's listening file plans: one whole file and four separate parts. |
| `install.py` | Copies the finished sounds, their source takes and records into the repo and writes the sound list's roost block. |

Remake the finished files from the takes: `finish_roost.py ~/ai-runs/aetherwild-demo/sounds/finish-spec-final.json OUT`
(the spec names each take and every edit; `audio/game/roost/finish-record.json` repeats them with repo paths).
