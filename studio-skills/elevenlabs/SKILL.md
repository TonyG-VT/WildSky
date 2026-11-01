---
name: elevenlabs
description: Make voices, dialogue, sound effects and music as audio files with the user's ElevenLabs account, through ElevenLabs' own command-line tool. Use when a job needs speech, voice-over, character voices, dialogue, sound effects, ambience, music, or the sound for intros and cut scenes, or when the user names ElevenLabs. For 3D models use tripo-blender; for other AIs use ai-team.
---

# ElevenLabs

The user said: "I have elven labs for that and it can use whatever else it needs for sound, music voices, intros, cut scenes and etc. just ask if we don't have a paid plan for it". Asked whether to add ElevenLabs' code library (SDK) now, they picked this answer from two Claude offered: "Use ElevenLabs to make the game's voices, music, sound effects, and intro and cut-scene audio as files. Add the SDK later, once the game's engine is picked."

Use plain words and do the work yourself. During an approved plan (for Nerdy Games, see `~/Code/nerdy-games/CLAUDE.md`), don't stop to ask: check results yourself and show what you made in your updates.

## Account (checked 2026-10-25)

- Plan: Pro, 610,000 credits a month (518 used on 10-25). The next reset is 2026-11-24 at 22:18 EST. Extra pay-as-you-go use isn't turned on, so jobs stop when the month's credits run out.
- The plan includes 44.1 and 48 kHz WAV and PCM output, instant voice cloning, and professional voice cloning (1 voice).
- When credits run out, or a job needs something the plan doesn't include, come back to the user: "just ask if we don't have a paid plan for it". Never upgrade the plan, buy credits or turn on extra billing yourself.

## Sign-in and key

- ElevenLabs' own setup (`onboard init`, then `onboard connect`, from the studio folder) signed the user in on 2026-10-25. It saved the sign-in in the macOS Keychain (item "elevenlabs"), and it made a key for the studio in `/Users/tony.guillaro/.config/elevenlabs/nerdy-games.env`: outside the studio folder, readable only by the user's Mac account.
- Run every command with that key loaded. The command-line tool isn't signed by a registered developer, so each time ElevenLabs ships a new version, macOS may ask the user to allow Keychain access before the tool can use the Keychain sign-in, and a background run would wait for that click. With the key loaded, the tool sends the key instead (seen in a `--dry-run` on 10-25; untested with a newer version). Start each Bash call with:
  `el() { ( set -a; . /Users/tony.guillaro/.config/elevenlabs/nerdy-games.env; set +a; exec npx -y @elevenlabs/cli@latest "$@" ) < /dev/null; }`
  and then run `el COMMAND ...`.
- Never open, print or `cat` that file, and never add `--debug` (it prints the request headers, key included). ElevenLabs' setup has the same rules. To check the key without showing it, run `npx -y @elevenlabs/cli@latest onboard check --answered --env-path /Users/tony.guillaro/.config/elevenlabs/nerdy-games.env < /dev/null`.
- If ElevenLabs says the key is missing or rejected, run `npx -y @elevenlabs/cli@latest onboard init --env-path /Users/tony.guillaro/.config/elevenlabs/nerdy-games.env < /dev/null` from `~/Code/nerdy-games` and follow what it prints (JSON: tell the user its `say`, run its `run`). It opens an ElevenLabs page in the user's browser, where they sign in and click Authorize. Never ask for a key in chat, and never accept one pasted there.
- Never sign the tool out (`auth logout`) or delete a key.

## Make audio

Use ElevenLabs' best model for each job and the best audio quality the plan allows. On 10-25 those were the models below; `el models list` shows the current speech models. Every command below passed the tool's own `--dry-run` check on 10-25, which checks a command without sending it, but none had made a sound yet: the user said "Not now" to a test. So on the first job, make one file of each kind and check it before making more.

- **Speech:** `el text-to-speech convert --voice-id VOICE --text "TEXT" --model-id eleven_v4 --output-format wav_48000 --output FILE.wav`
  - `eleven_v4` is ElevenLabs' highest-quality speech model, up to 10,000 characters per request. Direct the acting with tags in the text, such as `[whispers]`, `[laughs]`, `[excited]` or `[sighs]`, and with punctuation. It takes only two voice settings, `--voice-settings.stability` and `--voice-settings.similarity-boost`: no style, speed or SSML.
  - Split long text into several files with `--previous-text` and `--next-text`, so the joins sound natural.
  - Distance, room echo, filters such as `phone` or `old_radio`, background noise and left-right position: the `--audio-effects.*` options. `el audio-effects get_catalog` lists the IDs. Write a negative number with `=`, such as `--audio-effects.pan=-0.5`: with a space, the tool reads it as an option and stops. Echo and left-right position make a stereo file, and ElevenLabs refuses them for `pcm_*` output.
- **Several characters talking in one file:** `el text-to-dialogue convert --inputs '[{"text":"LINE","voice_id":"VOICE"},{"text":"LINE","voice_id":"VOICE"}]' --model-id eleven_v4 --output-format wav_48000 --output FILE.wav`. Up to 10 voices, and about 2,000 characters per request.
- **Voices:** `el voices search --search WORDS` finds voices the account can use, and `--gender`, `--age`, `--accent` and `--language` narrow the list. To design a new voice from a description: `el text-to-voice design --voice-description "DESCRIPTION" --model-id eleven_ttv_v3` returns previews, and `el text-to-voice create --generated-voice-id ID --voice-name NAME --voice-description "DESCRIPTION"` saves the one you pick.
- **Sound effects:** `el text-to-sound-effects convert --text "DESCRIPTION" --duration-seconds 3 --output-format wav_48000 --output FILE.wav`. Length 0.5 to 30 seconds; leave out `--duration-seconds` to let it choose. `--loop true` makes a seamless loop, and `--prompt-influence` (0 to 1, default 0.3) sets how closely it follows the words.
- **Music:** `el music compose --json '{"prompt":"DESCRIPTION","music_length_ms":60000,"model_id":"music_v2_5"}' --output-format pcm_48000 --output FILE.pcm`. Send the request as `--json`: the tool (version 1.7.1) refuses `--prompt` as a separate option and asks for parts of an older request format. Length 3 seconds to 10 minutes. Add `"force_instrumental":true` for no singing, or `"lyrics_text":"WORDS"` for the words to sing. Music has no WAV option: `pcm_48000` is raw sound with no file header, so wrap it as .wav before use (untested: 16-bit samples, 48,000 a second; on the first file, work out the channel count from its size, bytes ÷ (seconds × 96,000)). `mp3_48000_320` is the best MP3. For section-by-section control (intro, build, ending), make a plan with `el music composition-plan create --prompt "DESCRIPTION" --music-length-ms 60000 --model-id music_v2_5`, edit it, then send it with `el music compose --json '{"composition_plan":PLAN,"model_id":"music_v2_5"}' --output-format pcm_48000 --output FILE.pcm`. Prompts can't name real artists or use copyrighted lyrics.
- **Music and sound effects that fit a finished video (an intro or a cut scene):** `el music video_to_music --videos FILE.mp4 --description "DESCRIPTION" --model-id music_v2_5 --add-sfx true --separate-tracks true --output FILE.zip`. One video per command, up to 200 MB and 10 minutes. With `--separate-tracks true` the ZIP holds the music and the sound effects as separate files.
- Other ElevenLabs tools in the same command: `el dubbing` (the same speech in other languages, in the same voice), `el speech-to-speech` (change the voice in a recording), `el audio-isolation` (remove background noise), `el music separate_stems` (split a song into parts), `el speech-to-text` (turn speech into text), and `el flows video` and `el flows image` (video and image generation).
- Don't use `el say` for files: it plays the sound out loud.

## Where files go

- For a Nerdy Games game, use the audio folder the game's plan or `CLAUDE.md` names. If none is named yet, use `/Users/tony.guillaro/Code/nerdy-games/<game>/audio/source/elevenlabs` (create it).
- For one-off requests, use `/Users/tony.guillaro/Documents/ElevenLabs Audio` (create it).
- Next to each batch, keep a short text file with the prompts, voice IDs, models and seeds you used, so a sound can be made again or changed later.

## Check your work

- `afinfo FILE` (built into macOS) shows a file's length, sample rate and channels.
- Before and after a batch, check the credits and say what the batch used: `el user subscription get --format json --query '{tier: tier, used: character_count, limit: character_limit, resets: next_character_count_reset_unix}'` (tested 10-25). Don't use `el user get`: it returns more than the plan.

## Game code later

The user said: "Add the SDK later, once the game's engine is picked." Then, from the game's folder, run `npx -y @elevenlabs/cli@latest onboard check --answered --env-path /Users/tony.guillaro/.config/elevenlabs/nerdy-games.env < /dev/null` and follow what it prints. Keep the key in that file outside the studio folder: ElevenLabs' default is a file inside the project, and the studio keeps keys out of it.
