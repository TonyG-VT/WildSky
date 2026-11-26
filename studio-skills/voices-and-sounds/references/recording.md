# Recording, retakes and voice QA

Evidence: Riverheart's voice lanes, 2026-11-24 to 11-26 (`~/ai-runs/riverheart/wed/notes/voice.md`, `sound2.md`,
`granny-voice-c.md`), its cast file (`~/Code/nerdy-games/riverheart/content/voice/cast.json`) and its voice builder
(`~/Code/nerdy-games/riverheart/tools/voice/README.md`). The words of each line come from `natural-lines`.

## Settings that worked

- eleven_v4, stability 0.5, similarity_boost 0.75, 48 kHz (`wav_48000` or `pcm_48000`), one request per line, with
  timestamps. Stability as a delivery control: 0.35 loose (for flat takes), 0.5 base, 0.7 steady (for sing-song or
  over-acted takes).
- Cost: about 0.5 credits a character on this account, though `el models list` says 1.0 (proof run 2026-11-24: 51 credits
  for 106 characters, matching ElevenLabs' `character-cost` header).
- Loudness: two-pass `loudnorm` to -23 LUFS with `linear=true`, true peak -1.5 dBTP. ElevenLabs' clips measured -19.9 to
  -22.1 LUFS with peaks 16-20 dB above, so one plain gain fits; at -18 LUFS short, peaky clips came out under target and
  one switched loudnorm to dynamic mode (builder README).

## Word timings

ElevenLabs' alignment gives each token's start and end. The builder adds `wordStart`/`wordEnd`, the letters only, because
the pause after a punctuation mark goes to the token before it: in the proof clip the "!" of "aboard!" ran 0.88-1.20 s
and the audio was silent from 0.94. The last "!" was timed 80 ms past the end of the audio (clamp it). Digits stay
digits in the alignment ("3" stays "3"), so spell numbers out in the request. Audio tags such as `[casually]` are left
out of the words. Light caption words between `wordStart` and `wordEnd`.

## Lines with slot values (names, numbers)

Every set of slot values gets its own whole clip, spelled out in the voice, numerals on screen: "Full sentences never
stitch from it: every line with numbers has its own whole clip per value." (`cast.json`, numbers). A line's clip is
picked by its id, level and values (Riverheart: `pickClip(index, lineId, level, values)`).

## A number bank for counting paced by taps

- Two reads per number: "count" `{Words},` (in the middle of a count) and "last" `{Words}.` (the end). Riverheart: 0 to 20.
- Each number asked for with the two numbers before it as `previousText` and the two after as `nextText` (never heard),
  at stability 0.7, so it is said in the middle of a count ("run + steady").
- Check every number by speech-to-text: with the numbers before them as context, 14 came out "torteen" and 15 "thirteen"
  in every take; asked for with only the numbers after them, both came out right (`cast.json`, numbers.run.overrides).
- In play, a counted number fades out over 60 ms when the next number or a line starts, so only one voice speaks
  (`src/audio/sound.ts`, commit 541f97a).
- Why: the film listen-back heard Tuesday's isolated number clips as flat and cut off, with the last number of a count
  cut off by the next line (`~/ai-runs/riverheart/wed/listen-back.md`, Top fixes 2).

## QA, in order (granny-voice-c, 2026-11-26 12:40-13:42)

1. The builder's check: 48 kHz mono 16-bit; speech edges found with `silencedetect=noise=-50dB:d=0.08`; warnings when a
   speech edge is more than 0.3 s from the first or last word, the tail is over 2.0 s, loudness is more than 1 LU off,
   the true peak is more than 0.5 dB over, or a pause of 0.15 s or more falls inside a word (`tools/voice/src/check.ts`).
2. Noise floor as shipped at or under the bar on every line: `measure.py --floor-max -78` (Riverheart's bar).
3. Edges: `measure.py --edge-max -60` (13 of 55 takes failed).
4. Words: `el speech-to-text convert --model-id scribe_v3 --file F --language-code en --tag-audio-events false
   --numbers-format words --format json`, three tries, then compare after lowercasing, dropping tags and punctuation
   (`~/ai-runs/riverheart/wed/granny-voice-c/tools/wordcheck_takes_lib.py`). It hears accents literally ("ferry" as
   "fairy"): give a mismatch one human listen. It also catches real slips ("then" for "and", sound2).
5. Blind said-or-read pick among the takes that passed 1-4: `blind_round.py takes`, two passes if time allows; picks by
   votes, then how often heard "said", then the lowest floor. All 17 picks were heard "said".

Then build from the cache (take 1 of each line hashes the same as the plan's own request, so the build sent nothing: "0
sent, 39 re-processed"), rebuild the clip index, import the web copies, redo mouth cues, and measure the shipped .ogg
files again (`granny-voice-c/tools/final_checks.py`: floors -81.5 to -87.3, edges clean, 17/17 words).

## Retakes

Kinds (`~/Code/nerdy-games/riverheart/content/voice/tools/retakes_wed.py`; none changes the words, the voice or the caption):

| Kind | What changes | For |
| --- | --- | --- |
| re-roll | a new take number, same request | anything |
| lead-in | `previousText` of the speaker's own words before the line, never heard (examples: "I want to build", "Um, well,") | a line said like a word on its own |
| steady | stability 0.7 | sing-song or over-acted |
| loose | stability 0.35 | flat |
| tag | an audio tag before the words, left out of the timings | `[casually]` for announced or drill-like lines; `[excited]` or `[surprised]` with 0.35 for a quick talker who came out slow; `[pompous]` for an over-acted villain |

Make three new takes per line, play them blind against the take now playing, keep only winners. A slotted line is judged
on one set of values and the winning direction goes to all its clips. Kept in Riverheart: re-roll 13, tag 11, lead-in 8,
loose 7, steady 7, plus mixes such as "tag + steady" and "tag + lead-in". The sound2 round (2026-11-25) retook the lines
still heard as read and the slotted lines heard as drill-like, mostly with tags, and kept winners (`cast.json`,
retakes.sound2).

For soft moments, ask the listener for "soft if the moment is soft but always clearly voiced, so a child hears every word
over a quiet river: not a breathy whisper, not sing-song, not over-acted" (`retakes_wed2.py`): otherwise soft takes win as
whispers and vanish under the beds. Change the words of that sentence to fit the game.

If every take of a line still sounds read, the words are the problem: rewrite it with `natural-lines`, then record and
judge again (a rewritten line, "What color for your sweater?", was heard "said" on 2026-11-26).

## The voice builder (copy it from the game repo)

`~/Code/nerdy-games/riverheart/tools/voice/` is a Node tool (TypeScript, 180 tests, the API mocked) that turns a manifest
of lines into 48 kHz WAV clips plus word timings. It decides nothing about a game. What it does:

- A request hash (sha256 of what is sent) and a `.raw` cache of every response: "Keep .raw. It is what makes re-runs free."
  Changing the loudness target or the words format re-processes saved audio with no API call.
- `--dry-run` labels every line send, share, re-process, up to date or not selected, with the character count;
  `--max-chars` refuses to start over a budget.
- `check` (above), `listen-diff` (transcripts against the text), a number bank (0-120 by default).
- Retries 429 and 5xx up to 5 tries, honouring `retry-after`, 180 s timeout; the key only in the `xi-api-key` header and
  scrubbed from errors.
- Gaps: pronunciation dictionaries, `previous_request_ids`, the dialogue endpoint, streaming.

To use it in a new game: copy the folder; add its npm scripts (`"voice:build": "tsc -p tools/voice/tsconfig.build.json"`,
`"voice": "node tools/voice/dist/main.js"`) and its tsconfig line; make `bin/voice-with-key.sh` load the key file the
`elevenlabs` skill names (the wrapper loads it only for commands that send); run `npm test`, then `--dry-run`, then a
small real batch. Keep the `.raw` cache (default `OUT/.raw`): deleting it makes the next run pay again.

## Keeping recordings in step with the words

- A test that the words in every clip's timings equal the line's current text (slots filled, numbers spelled) at every
  voiced level: `~/Code/nerdy-games/riverheart/test/audio/voice-index.test.ts` ("has a recording of every line ... saying
  the line's words as they are now"). A changed line then fails the build until it is recorded again.
- New or changed lines wait in a list the game reads as "no recording yet" (Riverheart: `AWAITING_VOICE`, and
  `NOT_RECORDED` for sounds), and a hand-off file of changed lines lets the voice job record only those.

## Credits

Read the subscription before and after each job (the command is in the `elevenlabs` skill) and report the change. The
counter is account-wide (other jobs, speech-to-text) and lagged: the same reading at 13:17 and 13:37 (granny-voice-c).
Riverheart jobs, for scale: casting search with 64 designs and 46 library voices, 24,346 credits (plus about $25.90 of
OpenRouter listening); recording one voice's 17 lines with takes, 845; a round of 16 new sound effects, 7,704.
