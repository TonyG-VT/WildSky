# The roost's voices: stand-ins until the user picks

Every voice in `content/voice/` is a **stand-in**. The user hasn't picked Aetherwild's voices yet: they pick at look
checkpoint 1, from the listening file the voices job made (`~/ai-runs/aetherwild-demo/voices/casting/`). Until then
Copy A plays the roost with these. Copy A's notes and its start note should say so, for example:

> The voices are stand-ins: Rafi, Tassel and the Skywright speak in voices picked for this early copy. The real cast
> comes after you pick at the look check, and every line is recorded again in the voices you choose.

| Speaker | Stand-in voice | Why this one |
|---|---|---|
| Rafi | ElevenLabs library voice "Teddy Twinkle - Cute Cartoon" (`XjGYkUkzth8BPs29fmcV`) | heard blind as a real boy of 7 to 9 with a slight rasp, in every pass (the story room's brief: "seven, a real boy", "a little husky") |
| Tassel | the studio's designed voice `aw-tassel-t6-p1` (`0fRVJPAOU16Txqcn9Dsy`) | heard blind as light, airy and full of wonder; fit 4 of 5 twice |
| The Skywright (the built boy, look 1) | ElevenLabs library voice "Chutki - Cute Kids Cartoon Character" (`Jr72SE8p9OcJmr8hyX0D`) | heard blind as a natural child of about 8, boy or girl; clearly a different person from Rafi's voice |

These are also the voices the voices job recommends for those parts in the listening file, so if the user picks them,
nothing needs recording again.

## What's here

- `index.json`: the voice index (format `aetherwild/voice-index/1`, read by `src/audio/voice-index.ts`): 308 entries for
  the story room's 302 roost lines, at the one caption level `early`. Numbered lines have slots `["N"]`, one recording
  per number (the lesson's `LINE_NUMBERS`); the game passes the number as both `N` and `n`. The Skywright's numbered
  lines have three takes each: `sky.count.01`, `sky.count.01.t2`, `sky.count.01.t3` (and the same for `sky.think.01` and
  `sky.tell.01`), so a long count doesn't loop one recording.
- `clips/<speaker>/<id>.ogg`: 415 recordings, Opus 48 kbps, -23 LUFS, a 4 ms fade-in and an 8 ms fade-out.
- The lines came from the story room (branch `lane/story-room`, commit `8c093ae`, `content/lines/roost.lines.json` and
  `roost-story.lines.json`).

## Checks (all passed on 2026-12-06)

`node tools/voice/check_voice.mjs --lines <the story room's content/lines>`:
1. the game shell's own `checkVoiceIndex` finds no problem;
2. every recording the index names is there as an Ogg file;
3. every roost line has its recordings, each number its own, and each recording's words are the line's current words
   (a changed line fails here until it is recorded again);
4. the lesson's `bankProblems` finds no kind or number missing in the line bank made from the index (56 kinds, at least
   8 versions of each repeated kind).

Every recording was also heard back: whisper.cpp heard 384 of 415 word for word at first; ElevenLabs' speech-to-text
confirmed 22 of the 31 others (whisper's spellings of game words such as "perch" and "Gearling"), and the rest were
recorded again until heard right, except two whose words the voice says its own way in every take (noted for the story
room): `rafi.last-two.call.01` "It's stopped!" is heard "It stopped", and in `rafi.told.nothing.02` the short "Oh." between
two sentences comes out as a soft sigh. The noise floor as shipped is at or under -78 dB on all but 3 clips (-76.5 to
-77.6 dB: `rafi.count.01.n6`, `rafi.told.waiting.08`, `sky.count.01.n4.t3`); 9 clips have an edge a little louder than
the 45 dB bar (`rafi.bump-hidden.06`, `rafi.count.01.n3`, `rafi.told.need-numbers.03`, `sky.count.01.n10.t2`,
`sky.count.01.n3.t3`, `sky.tell.01.n2.t2`, `sky.tell.01.n5.t2`, `sky.think.01.n7`, `tassel.growl.01`) and rely on the
fade. Re-take those first when the picked voices are recorded.

## Recording again in the picked voices

The voices job's run folder has the whole pipeline (`~/ai-runs/aetherwild-demo/voices/roost-standin/`):
1. write a cast file with the picked voice ids (`{"rafi": {"voiceId": ...}, "tassel": {...}, "child": {...}}`);
2. `python3 -I tools/voice/roost_manifest.py <story room content/lines> CAST.json MANIFEST.json`;
3. check the ElevenLabs balance (the elevenlabs skill), then
   `sh library/rh-voice-builder/voice-with-key.sh build MANIFEST.json --out OUT --dry-run`, then the same without
   `--dry-run` and with `--max-chars` just over the dry run's count (the whole roost is about 13,600 characters, about
   6,600 credits);
4. measure, hear back and re-take as the voices-and-sounds and voice-caption-sync skills say, write the picks as
   `final.json` (format in `tools/voice/import_voice.mjs`), then `node tools/voice/import_voice.mjs final.json` and
   `node tools/voice/check_voice.mjs`.
