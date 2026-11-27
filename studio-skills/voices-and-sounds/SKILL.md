---
name: voices-and-sounds
description: Cast, record, check, finish and mix a game's voices and sounds. Covers casting a cast whose voices are truly different people (library and designed voices, a distinctness check against real voices, a blind same-person judge, a quality such as age judged against an anchor voice), recording settings and retake kinds, numbers in sentences, voice QA (noise floor as shipped, cut-off edges, word match, blind said-or-read picks), sound-effect and creature-sound prompts, blind sound rounds with known-bad controls, footsteps, ambience and music loops, loudness, the browser mix, web audio files, the film listen-back and listening files for the user. Use it whenever a job casts, records, retakes, checks, levels, loops, mixes or judges voices, effects, ambience or music, or someone says the voices sound the same, a recording sounds bad, or a sound is fake, corny or the wrong animal.
---

# Voices and sounds

This skill is the craft around a game's sound: casting voices that are truly different people, recording and checking
every line, making and judging sound effects, creature sounds, footsteps, ambience and music, finishing and mixing them,
and hearing the whole game the way a player does. The `elevenlabs` skill has the account, the key and the commands; this
one names a command only where a flag matters. The words belong to `natural-lines`: when every take of a line sounds
read, change the words there. `doodle-voice` and `noodle-voice` lock one approved character's voice; this skill casts and
checks a whole cast. What a game sounds like, who speaks in it and what "right" means for it are the user's call, so a
check that depends on the game says "if the game has X". Everything here was proven on Riverheart, 2026-11-24 to 11-27;
Riverheart facts appear only as evidence. Deeper detail is in `references/`.

The user's words that set the bar for Riverheart (`~/Code/nerdy-games/docs/decisions.md`):
- 2026-11-24, about 17:00 (the said-or-read bar for every voice read): "Now, regarding the scripts and the words said, read, spoken, anything along those lines, you need to ensure there's no AI slop and it's using real sentences like a natural human would use, a child would use, etc."
- 2026-11-24, about 22:50: "You need to redo or customize ripples sounds, as it sounds like a cat in most things. / Granny also doesn't sound old enough nor does she have that sound of an old loving grandmother"
- 2026-11-25, 00:52: "the dragon sounds like a bird now instead of a cat. You would need to customize a custom sound for the little dragon and its emotions and what it's doing. The villain sound effects are just absolutely corny and horrible."
- 2026-11-25, about 23:05: "Grandmother's voice needs to be changed to something else. It sounds detached from the game. I don't know how to explain it. It does not sound like it's part of the game, and it's a bad audio recording."
- 2026-11-26, about 01:05: "Those are all the same voice."

The last four came from the user listening. At least two came after an AI listener had passed the same work (a recast
it ranked first and called "crystal clear"; creature sounds it passed as "creature"). So measure what can be measured,
judge blind with controls, and let the user hear it before calling it done.

## Steps

**Casting**

1. **Start from the user's words.** For every voice and sound, copy what the user said it must be into the job, word for
   word. If a quality the job needs isn't in their words (an age, an accent, a creature's sound family), ask them, with
   your recommendation. Why: each Riverheart recast answered one of their sentences, and only they know what the game is.
2. **Search wide, then measure before anyone listens.** Library voices: page every voice of the kind needed
   (`el voices get_shared ... --page-size 100 --page N`, free calls), plus filters and search words; record a library
   voice by its id (no add step needed); skip voices with a custom rate (`fiat_rate`), which may cost extra. Designed
   voices: one description per voice, each a different person by pitch, texture, pace, manner and region, with the
   character's real lines as the preview text. Measure every take: noise floor as shipped (`measure.py`), full range
   (`ltas.py`), and all three previews of every design. Why: 7,157 library voices gave Riverheart one clean voice heard
   as older than the voice then in the game, 59 descriptions gave four more, and the recast an AI ranked first measured
   -68 dB and carried almost nothing above 4 kHz.
3. **Cast in the game's own model, settings and mix.** Record every candidate with the game's speech model and settings,
   on the same few real lines. Never judge a voice by the designer's preview. Why: eleven_v4 made designed voices sound
   higher and plainer than their previews, which pulled them toward one voice (`references/casting.md`).
4. **Prove the cast are different people, two ways.** `distinct.py` against a baseline of real voices recorded the same
   way (every pair at least 2.5 apart, and the leave-one-line-out match right on every line), and `voice_judge.py same`
   (no pair heard as one person in either order). Why: "Those are all the same voice." followed 20 near-identical
   descriptions that were never compared (they measured 0.37 to 1.71 apart); and the pair judge still took some voices
   for one of the finalists, so neither check is enough alone.
5. **Judge a named quality side by side with an anchor.** If the user named a quality (older, for example), play each
   candidate next to a reference voice in both orders with two seeds (`voice_judge.py anchor`) and count wins. Never use
   an absolute estimate. Why: Gemini heard one file as 75 in one round and as "a 55-60 announcer" in another; side by
   side, the five finalists each won 3 or 4 of 4 against the game's voice at the time.
6. **Let the user choose from a listening file.** Each voice alone at the game's voice level, then inside the game's
   beds at the character's spot with the ducking and the limiter (`listen_file.py`, game mode), with a .txt of start
   times, and the two most alike voices kept apart in the order. Why: the user's pick ("Voice 5", 2026-11-26 12:33) came
   from such a file; AI listeners only remove weak options.

**Recording**

7. **Record with the settings that worked.** eleven_v4, stability 0.5, similarity 0.75, 48 kHz, one request per line,
   with word timings. Spell numbers out in the request. Give every set of slot values its own whole clip: never stitch a
   sentence. For counting paced by taps, use a number bank whose numbers are each asked for with their neighbours as
   never-heard context (`references/recording.md`). Why: the film listen-back heard isolated single-number clips as
   flat, and the last number of a count cut off by the next line.
8. **Check every take in this order, and drop failures before any listener hears them.** The builder's own check; the
   noise floor as shipped at or under the game's bar on every line (Riverheart's: -78 dB); the first and last 10 ms at
   least 60 dB under the loudest 10 ms; speech-to-text equal to the line; then a blind "which take sounds most said" pick
   among the survivors (`blind_round.py takes`); after the import, speech-to-text once more on the shipped files as the
   last word-and-number check. Take from the voice builder's cache first (its dry run), so only new takes cost credits.
   Why: 13 of one voice's 55 takes had a cut-off edge, and listening is the scarce part. Riverheart's four story and
   words rounds of 2026-11-26 ran this order and shipped 24/24, 5/5, 19/19 and 22/22 files word for word, numbers exact
   (`~/ai-runs/riverheart/wed/notes/monday-story.md`, `story-retake.md`, `monday-words.md`, `words-fix.md`). Those
   rounds failed a take on any builder warning, an edge less than 45 dB under the loudest 10 ms, or a floor above -78 dB
   as shipped (-76 where fewer than two takes of a recording made -78: `wed/monday-words/tools/judge.py`); the 60 dB edge
   bar above is the stricter one. Write the bars you used in the job's notes.
9. **Retake what sounds read, with named kinds.** Three new takes against the take now playing, judged blind: re-roll (a
   new take number), lead-in (a never-heard `previousText` of the speaker's own words), steady (stability 0.7, for
   sing-song or over-acted), loose (0.35, for flat), or an audio tag (`[casually]` for announced or drill-like lines).
   Keep winners only. Judge a slotted line on one set of values; the winning direction goes to all its clips. If every
   take still sounds read, reword with `natural-lines`. Why: these kinds won Riverheart's blind A/B rounds (kept:
   re-roll 13, tag 11, lead-in 8, loose 7, steady 7, plus mixes; `~/Code/nerdy-games/riverheart/content/voice/cast.json`).
   - Put the take now playing, unnamed, in every set: the same pass then says whether a new take beats it. Run two
     passes with different shuffles side by side; Riverheart's agreed on every set (4 min each for 42 files, Gemini
     `gemini-4-neon-xhigh`; `~/ai-runs/riverheart/wed/notes/story-retake.md`, 2026-11-26 16:32 to 16:58).
   - For short drill-shaped lines that 3 to 6 plain re-rolls left "read", `[casually]` won all five sets in both passes;
     13 of 15 new plain re-rolls passed the hard checks and none was picked (same notes). For a voice whose words
     changed after recording, give the listener a reference: the words jobs copied each character's current game take
     into every set's folder ("every pick should sound like that same character"; `blind_round.py`'s `refs`).

**Sounds**

10. **Prompt a sound by what makes it, not by what it is like.** Describe the source, its size, its distance and what it
    does, and nothing else. Don't name an animal or thing whose stock sound you don't want, and don't rely on a "no X"
    list. Why: "dragon" and "kitten" gave cats, a bird stand-in then gave a bird, "No wind howl, no thunder, no growl"
    still gave "a harsh, distorted monster", and plates with "a light airy swish" became a storm (`references/sounds.md`).
11. **Judge sounds blind, with known-bad controls in every batch.** Use the takes the user rejected as controls, name the
    files at random, level the copies, and give answer options that name every family the user wouldn't accept, the
    stand-in you prompted with included (`blind_round.py sounds`). A batch whose controls pass is void. Why: Riverheart's
    controls were heard as bad 78 times in 80, so the listener could hear the fault; but the creature round offered "a
    baby bird" as an acceptable answer and passed bird sounds the user then rejected.
12. **Make in code what no prompt gives.** Slow a take down, layer bursts, gate a hum between chirps, and judge the
    result blind like any take (example: `~/ai-runs/riverheart/content/sfx/tools/ripple2_layer.py`). If the game needs
    a sound for each feeling and action of a character (the user asked this of Riverheart's creature), plan it with the
    user one sound at a time: see To try.
13. **Finish every take with one gain and the right edit (`finish_sfx.py`).** One-shots: loudest 400 ms at -18 LUFS
    momentary, silence trimmed when the sound must start with its cue. Beds: -23 LUFS integrated. Ambience loops: cut a
    loud gust or call out and crossfade (never a level-rider), then a 0.25 s seam. Music: kept from 4 s in to before the
    closing fade, with a 4 s crossfade. True peak at most -1.5 dBTP. Footsteps: cut from short walks after removing their
    hiss, and evened per surface through the game's own filter (`references/sounds.md`). Why: with these targets the
    mixer sets every level with plain gains; the methods that were dropped were heard as faults.

**Mix, web files and the whole game**

14. **Mix with buses, ducking under every voice line and a limiter; check single sounds at game levels.** Riverheart's
    numbers (`~/Code/nerdy-games/riverheart/src/audio/mixer.ts`): buses voice 1.6, effects 0.9, beds 1; under a voice,
    beds glide to 0.4 (0.18 s down, 0.7 s up) and effects to 0.6 (0.08 s down, 0.5 s up); a compressor as limiter
    (threshold -3 dB, knee 3, ratio 16, attack 3 ms, release 200 ms). They are one game's numbers: start there, change by
    ear. Why: effects ducking came from the film listen-back, where stacked effects and chirps covered lines.
15. **Ship web copies that never change by accident, loaded before play.** Opus in .ogg with the bitexact flags (voice
    48 kbps, effects 96, music 128); identical masters share one file; WAV masters stay outside the repo. Preload every
    sound before play starts, in play order. Trigger sounds from the commands scenes already send ("thing: clip" to
    sound, gain, delay, loop), never from file names. Keep a test that each clip's word timings equal the line's current
    text (`references/mix-and-web.md`). Why: re-runs then change nothing in git, and a changed line can't keep an old
    recording.
16. **Hear the whole game the way a player does.** Film a play-through with its sound, cut it into parts
    (`film_parts.py`), measure each chapter (`film_loudness.py`), and have a listener answer the six listen-back
    questions (`references/prompts.md`). Fix in one round, then give the user a listening file with a .txt of times.
    Why: Riverheart's film found what no clip check did: effects over speech, flat counting, whispers lost under the
    beds, and a villain line heard as menacing.

## Checks that prove it worked

| What | Bar | How |
| --- | --- | --- |
| Different people | every pair at least 2.5 and the match right on every line; no pair "same" in either order | `distinct.py` exit 0; `voice_judge.py same` |
| A quality the user named | each voice wins at least 3 of 4 against the anchor (Riverheart's finalists: 3/4 or 4/4) | `voice_judge.py anchor` |
| Clean recording | noise floor as shipped at or under the game's bar on every line, not the median (Riverheart's: -78 dB) | `measure.py --floor-max` |
| Full range | bands close to a known-clean voice recorded the same way (no numeric bar) | `ltas.py` |
| Not cut off | first and last 10 ms at least 60 dB under the loudest 10 ms | `measure.py --edge-max -60` |
| Right words | speech-to-text equals the line after normalizing, numbers as words, on the takes and again on the shipped files (Riverheart: 17/17, 18/18, 159/159 after one re-record; 24/24, 5/5, 19/19, 22/22 shipped) | scribe_v3 (`elevenlabs`) |
| Said, not read | every pick heard "said", blind | `blind_round.py read` |
| Sounds | every control heard as failing; kept takes pass every question in the plan | `blind_round.py read` exit 0 |
| Levels | one-shots -18 LUFS momentary, beds -23 integrated, true peak at most -1.5, or "(true-peak cap)" and the bed set by ear | `finish_sfx.py measure` |
| Web files | a rebuild changes no bytes; every clip's timings equal its current text; with the network cut after loading, every line ready within 150 ms (Riverheart: slowest 13 ms) | the game's own tests (`references/mix-and-web.md`) |
| The whole game | chapters close in loudness (Riverheart: -15.3 to -17.2 LUFS) and every listen-back finding fixed or answered | `film_loudness.py`, the listen-back |
| The user | the user has heard it, and their verdict is logged in their words | `~/Code/nerdy-games/docs/decisions.md` |

## Pitfalls

**Casting**
- A listener asked about character fit misses recording quality. The 2026-11-24 recast was ranked first and called "crystal clear", but measured -68 dB and stopped near 4 kHz; the user heard "a bad audio recording". Measure every candidate. Found: `~/ai-runs/riverheart/voice-judge/granny2/legend.json` (2026-11-24) and the granny-voice job's measures, 2026-11-25.
- Near-identical descriptions make one voice. The first recast wrote 20 descriptions that differed only in wording (several repeated word for word; two of the six voices shown to the user had the same description), kept only preview 1 and never compared the voices: they measured 0.37 to 1.71 apart, 14 of 18 lines matched. Write each description as a different person and run `distinct.py`. Found: `~/ai-runs/riverheart/wed/granny-voice/designs/d1.json` to `d20.json`, `~/ai-runs/riverheart/wed/done/granny-voice.json`, 2026-11-25/26.
- Design previews 2 and 3 are often noisy. Preview 1 was clean (-78 dB or less) in 61 of 66 design calls, previews 2 and 3 in 10 and 14; muffled (4-6 kHz under -35 dB) 3, 11 and 26 times. Measure all three. Found: `~/ai-runs/riverheart/wed/granny-voice-b/designs/profile.jsonl`, 2026-11-26.
- The speech model changes a designed voice: eleven_v4 higher and plainer than the preview; eleven_v3 closer to it but cut word ends and added noise; eleven_multilingual_v2 younger. Cast in the game's model. Found: `~/ai-runs/riverheart/wed/listen/granny-voices-3.txt`, 2026-11-26.
- Library voices sound younger than their tags: none of 306 clean ones was heard clearly over 70. Audio isolation lifted a noisy take only from -64 to -74 dB. Found: `~/ai-runs/riverheart/wed/done/granny-voice-b.json`, `~/ai-runs/riverheart/wed/notes/granny-voice-b.md`, 2026-11-26.
- Absolute ages swing (the same file heard as 75 in one round and as "a 55-60 announcer" in another), and Gemini's one-file "said or read" flag marked every voice "read". Compare side by side in both orders. Found: `~/ai-runs/riverheart/wed/done/granny-voice.json`, `~/ai-runs/riverheart/wed/notes/granny-voice-b.md`, 2026-11-25/26.
- `setsearch.py`'s `clean()` checks the floors of lines 1 and 3 by position and only the median of all three, so a voice with -76 dB on its middle line passed a "-78 on every line" bar. Use `max(floors) <= bar`. Found: `~/ai-runs/riverheart/wed/granny-voice-b/tools/setsearch.py`, `~/ai-runs/riverheart/wed/granny-voice-b/takes/gap.json`, 2026-11-26.

**Recording**
- A listener told the brief forgives what a blind listener hears: a villain line passed a brief-aware audition, was heard blind as "an over-acted cartoon villain", and in the film as menacing. Judge blind at least once. Found: `~/Code/nerdy-games/riverheart/content/voice/listen-back/flags.json`, `~/ai-runs/riverheart/wed/listen-back.md`, 2026-11-24.
- Context blends numbers: with the numbers before them as `previousText`, 14 came out "torteen" and 15 "thirteen" in every take. Give those only `nextText`, and check every number by speech-to-text. Found: `~/Code/nerdy-games/riverheart/content/voice/cast.json` (numbers.run), 2026-11-25.
- Soft lines get whispered and vanish under the beds. Ask for "soft if the moment is soft but always clearly voiced ... not a breathy whisper". Found: `~/Code/nerdy-games/riverheart/content/voice/tools/retakes_wed2.py`, 2026-11-25.
- Speech-to-text hears accents literally ("ferry" as "fairy"), but it also caught a real slip ("then" for "and"). Give a mismatch one human listen before retaking. Found: `~/ai-runs/riverheart/wed/done/voice.json`, `~/ai-runs/riverheart/wed/notes/sound2.md`, 2026-11-24/25.
- Word timings put a punctuation mark's pause on the word before it ("aboard!" ran 0.88-1.20 s, silent from 0.94), keep digits as written, and can run past the audio's end (80 ms). Light caption words by `wordStart`/`wordEnd`, spell numbers out, clamp times. Found: `~/Code/nerdy-games/riverheart/tools/voice/README.md`, proof run 2026-11-24.
- A louder loudness target breaks short clips: at -18 LUFS short, peaky clips came out under target and one switched loudnorm to dynamic mode. Voice at -23, two-pass, linear. Found: `~/Code/nerdy-games/riverheart/tools/voice/README.md`, 2026-11-24.
- `[curious]` and `[warmly]` made Bea hushed and breathy, with sighs and long pauses (both passes). A lead-in (`previousText`) alone often starts speech on the very first sample: 5 of 10 lead-in takes failed the edge bar and 3 more got a builder warning; a tag with a lead-in kept clean edges (7 of 10 passed). Found: `~/ai-runs/riverheart/wed/notes/story-retake.md`, 2026-11-26.
- scribe_v3 writes some numbers as numerals even with `--numbers-format words` ("How many more make 10?", 3 of 3 tries on one file). Read 0 to 10 as words on both sides before comparing, or a right take reads as a miss. Found: `~/ai-runs/riverheart/wed/notes/words-fix.md`, 2026-11-26.
- In Riverheart's voice builder the LAST matching `cast.json` retakes entry wins, whole: put a new round's entries at the end, repeat in each new entry everything an older `'*'` entry gave the line (tag, settings, `previousText: None`), and never re-run an older round's apply script that re-appends its entries after the new ones. Check each plan entry against its picked take (speaker, text, previous and next text, take, settings) before the final build; its dry run should then show 0 requests. Found: `wed/notes/story-retake.md`, `wed/notes/monday-words.md` (`wed/monday-words/tools/apply.py`), 2026-11-26.
- When a recorded line's words change: edit the line, re-plan, take again; the builder re-sends only the new takes (10 sent, 100 up to date from the cache). Delete the re-used take ids from the take measures and word checks first, or the old words' results are kept. When a short level's text splits off a recording that several levels shared, the import writes the old take again under the other level's name, byte for byte (26 files for 22 recordings): not an error. Found: `wed/notes/words-fix.md`, 2026-11-26.

**Sounds**
- Naming the source pulls its stock sound, and so does a stand-in: "dragon" and "kitten" gave cats ("Dragon sound effects are often big-cat sounds pitched up"); prompts rewritten around a small bird gave the bird the user then heard. Found: `~/ai-runs/riverheart/content/sfx/tools/ripple2.py`; `~/Code/nerdy-games/docs/decisions.md`, 2026-11-25 00:52.
- A blind listener only rules out what its answers name. The creature round's options were cat, person, storm, creature ("for example a baby bird") and other; bird sounds passed. Found: `~/ai-runs/riverheart/content/sfx/tools/ripple2_judge.py`, 2026-11-24.
- A "no X" list doesn't keep X out ("No wind howl, no thunder, no growl" gave a monster in every take); a word in the description takes over (plates with "a light airy swish" became a storm wind in all seven takes despite "no storm"); cartoon style words ("comic", "slide whistle") gave what the user called "absolutely corny and horrible"; a tiny lamp lighting came back as "a fireball or furnace whoosh". Describe only the wanted sound and its size. Found: `~/ai-runs/riverheart/content/sfx/sfx-list.json`; `~/ai-runs/riverheart/voice-judge/sound2-new1`, `~/ai-runs/riverheart/voice-judge/monday-r1`, 2026-11-24 to 26.
- Some sounds no prompt gives: 14 "sniff" tries (three prompts plus pitched-up versions) all sounded like a grown-up's nose to the blind listen; the next round made it in code. Found: `~/ai-runs/riverheart/wed/done/sound.json`, `~/ai-runs/riverheart/wed/notes/sound2.md`, 2026-11-24/25.
- "No build-up" in a music prompt still built up and ended, and a glockenspiel grew into a tune over talking. Use a composition plan with the build-up and ending ruled out and without such instruments. Found: `~/ai-runs/riverheart/content/sfx/sfx-list.json` (music.lesson), 2026-11-24.
- A level-rider on ambience dipped to silence around each gust and call. Cut the loud stretch out instead. Found: `~/ai-runs/riverheart/voice-judge/sound3-r5b`, `~/ai-runs/riverheart/wed/notes/sound3.md`, 2026-11-25.
- Loops heard alone at one loudness sounded harsh; at the game's levels the same audio was heard as gentle rustling and soft dusk calls. Judge loops at game levels. Found: `~/ai-runs/riverheart/wed/done/sound3.json` (sound3-r7), 2026-11-25.
- A fallback level used when the world isn't there left evening birds about 14 dB too loud. Test that every fallback stays under 0.6 of its near level. Found: `~/ai-runs/riverheart/wed/notes/sound3.md`, 2026-11-25.
- Footsteps cut from walks with the hiss left in were heard as "synthesized noise bursts"; grass takes carried a 30-80 Hz boom heard as boxy (fixed with a 160 Hz two-stage high-pass); takes of one ground were up to 8 dB apart; every dirt-path take sounded like gravel; the walk clip had four footfalls a loop, not two. Found: `~/ai-runs/riverheart/wed/notes/sound3.md`, `~/ai-runs/riverheart/wed/notes/fix1-sound.md`, 2026-11-25/26.
- A sound must match the size of its source: tiny villagers' chatter was heard as full-size grown-ups indoors. Found: `~/ai-runs/riverheart/wed/notes/sound3.md`, 2026-11-25.

**Mix, judges and runs**
- Even chapters don't mean an even mix: chapters measured within 2 LU, yet single sounds jumped out (stacked effects over speech, chirps, whispers). Listen as well as measure. Found: `~/ai-runs/riverheart/wed/listen-back.md`, question 4, 2026-11-24.
- The true-peak cap leaves a peaky bed under its target (a river bed at -28.8 LUFS, not -23). `finish_sfx.py` prints "(true-peak cap)": set that bed's gain by ear in the mix. Found: `~/ai-runs/riverheart/content/sfx/manifest.json`, 2026-11-24.
- Gemini's video A/B picked whichever clip played first; sound-only A/B in both orders agreed. Compare sound with sound. Found: `~/ai-runs/riverheart/wed/notes/fix1-sound.md`, 2026-11-26.
- Gemini CLI rounds can hang (15 and about 13 minutes, no answer). `blind_round.py run --timeout` stops only its own process group. Found: `~/ai-runs/riverheart/wed/notes/granny-voice-c.md`, 2026-11-26.
- A whole pass in one prompt may never answer: 19 sets (71 files) to `gemini-4-neon-xhigh` started its own sub-agents and "strict second-opinion critics" and was stopped at 25 minutes with nothing, in both passes; monday-story's halves of 12 sets took 32 to 34 minutes. Split into groups of 4 or 5 sets with the sentence "Work through the sets one after another and answer as soon as every set has its pick: no second rounds.", all groups at once: 2 to 4 minutes each (4 groups x 2 passes), and 2.2 to 3.8 minutes with 10 runs at once. `blind_round.py takes --group 5` does this. Combining passes must allow one that skipped some sets. Found: `~/ai-runs/riverheart/wed/notes/monday-words.md` and `words-fix.md` (Know-how), `monday-story.md`, 2026-11-26.
- The credit counter is account-wide (other jobs, speech-to-text) and lags (the same reading at 13:17 and 13:37). Report each job's change with that caveat. Found: `~/ai-runs/riverheart/wed/notes/granny-voice-c.md`, 2026-11-26.
- Play could start before every sound had loaded (on a slow link the 11.4 MB took a few seconds). If the game has a start screen, decide with the game's lead whether it waits. Found: `~/ai-runs/riverheart/wed/done/sound.json`, 2026-11-24.
- A line that starts under a loud sound is lost. Time a line after the sound's loud part, measured, not after its clip length or a guess: Riverheart's horn is loud from 0.1 to 1.3 s (-39 dB by 1.5 s), so Bea's line waits `HORN_MS` 1400, and a test fails any line that starts within that of a horn (`test/lessons/horn.test.ts`). Found: `~/ai-runs/riverheart/wed/notes/monday-lessons.md`, 2026-11-26.
- The import replaces the shipped files: copy the old ones aside first if the user's listening file plays old and new side by side. Found: `wed/notes/monday-words.md`, 2026-11-26.
- Another job's voice folder is not yours to build in: `cp -Rc` (an APFS clone) of a 715 MB content folder with its cache gave a private copy at once, using no disk until changed. Found: `wed/notes/story-retake.md`, 2026-11-26.

## Scripts

In `scripts/`. Scripts that need numpy or scipy run with `~/.local/opt/coacd-1.0.14/bin/python -I` (Homebrew's python3
doesn't have them); the rest with `/opt/homebrew/bin/python3 -I`. All need ffmpeg (`/opt/homebrew/bin`). Each file's header
says how to run it, where it came from and how it was proven. They were proven on copies of Riverheart's files in a
scratch folder, 2026-11-26; none of them calls ElevenLabs.

- `distinct.py` (numpy, scipy): are these voices different people? Pitch, formants and MFCCs per voice, symmetric KL per pair, and a leave-one-line-out match; `--base DIR:VOICE,...` adds a real-voice baseline. `VOICE... --dir D --lines a,b,c [--pattern '{voice}.{line}.{take}.wav'] [--min 2.5] [--json]`; exit 0 PASS, 1 FAIL, 2 bad input. The 2.5 bar was calibrated on one baseline (nine library women, three lines, eleven_v4). Proof: the five finalists with that baseline printed closest pair 2.63, matching 15/15, baseline min 2.55 (27/27), PASS, identical to Riverheart's `judge/distinct-final.txt`; the six voices the user called the same printed 0.37-1.71, 14/18, FAIL.
- `measure.py`: noise floor as shipped (two-pass loudnorm to `--lufs`, Opus at `--opus-kbps`, ffmpeg's astats noise floor), gap noise, and the 10 ms edges; `--floor-max`, `--edge-max` fail files (exit 1). One JSON line per file. Proof: floors equal to Riverheart's `takes/gap.json` within 0.01 dB; `--floor-max -78` caught the -76.05 dB line `setsearch.py` let through; on 55 takes, floors and edges identical to `measures.json`, 13 edge failures.
- `ltas.py` (numpy): `NAME=FILE[,FILE] ...`: band levels 2-16 kHz against 0.5-2 kHz. Proof: the rejected recording printed -60.0 dB at 4-6 kHz, the five finalists -7.9 to -27.8.
- `voice_judge.py` **(calls OpenRouter, a paid service, unless `--dry-run`)**: `join` makes one audition file per voice (offline); `same` asks every pair in both orders; `anchor` asks each voice against an anchor, both orders x seeds. The key comes from `OPENROUTER_API_KEY` in that one command's environment, set as `~/Code/nerdy-games/CLAUDE.md` (Tools on this Mac, OpenRouter) says; answers are cached with their cost. Proven in Riverheart as `pair_judge.py` and `older_judge.py` (google/gemini-4-neon, about $25.90 for 1,587 requests in the whole search). Proof here, offline only: `join` rebuilt six of Riverheart's audition files byte for byte; with Riverheart's saved answers as the cache, `same --dry-run` printed "same 0/2" for all ten pairs and `anchor --dry-run` printed 3/4 or 4/4, as Riverheart had; against a stand-in server on 127.0.0.1 it sent 18 well-formed requests (two audio parts each, seeds 3001-3002 for the anchor), cached them and re-sent nothing; with no key it stops with exit 2; any other endpoint is refused.
- `blind_round.py` **(uses the Gemini subscription in `run`; `takes`, `sounds` and `read` are offline)**: `takes PLAN DIR [--group N]` (sets of takes of one line; `--group` splits them into batches of N that `run` sends side by side; a plan's optional `refs` puts each character's current game take in every batch), `sounds PLAN DIR` (rate or classify, controls in every batch, levelled copies under random names), `run DIR --model M` (every batch at once through `nerdy ai-accounts gemini 1`, `--mode accept-edits` by default, `--timeout 900`), `read DIR...` (picks or verdicts; exit 1 if a control passed or an answer is missing). Plans hold the game's own questions and controls; nothing has a default. Proven in Riverheart as `judge.py` (17 recordings, every pick heard "said") and as `sound3_judge.py` and `ripple2_judge.py` (20 rounds with saved verdicts, counting three monday-sound rounds run the same way). Proof here, with a stand-in for the Gemini command: two takes passes combined by votes, then "said", then the lowest floor; rate and classify rounds found every control; a listener fooled by the controls marked both batches UNTRUSTED (exit 1); a listener that never answered was stopped by its own process id at `--timeout 3`. And on 2026-11-27, with a stand-in: 7 sets in batches of 3 (3 batches, each prompt with the "no second rounds" sentence and the reference voice, the audio tag left out of `sets.txt`), two passes combined (ties to the lowest measure), a pass that skipped a set in every batch, and a batch with no answer, whose lines were reported as "no vote" (exit 1); a plan without `--group` still made one folder.
- `finish_sfx.py` (numpy): `oneshot [--trim]`, `bed`, `loop IN... [--cut A-B] [--seam 0.25] [--join 1.0]`, `music [--head 4 --tail 4 --fade 4]`, `measure`, each to `--target` with `--tp -1.5`; `--json` records the edits and gain. Proof: rebuilt seven of Riverheart's finished sounds (a trimmed one-shot, two plain one-shots, a capped bed, two loops with a stretch cut out, a music loop) byte for byte (same sha1).
- `listen_file.py` (numpy): `PLAN.json OUT.m4a`, steps `say`, `wav`, `gap`, `alone`, `mix`; plain mode evens each piece to -20 LUFS and the file to about -16 (true peak at most -1.5); game mode plays clips at the game's levels over its beds with ducking and an emulated limiter, and writes `OUT.timeline.json`. Proof: game mode rebuilt Riverheart's five-voice casting file with the same length (176.48 s), timeline and loudness (-15.8 LUFS, LRA 13.8).
- `film_parts.py` and `film_loudness.py`: `FILM.mp4 OUT_DIR [--chapters film.json|chapters.txt] [--max 200]` cuts 960x540 parts for a listener with a `parts.txt`; `FILM.mp4 [--chapters ...] [--json OUT]` measures each chapter. Proof: on a copy of the 2026-11-24 film, the same three parts (same sizes) and `parts.txt` as the listen-back used, and the same numbers as its `loudness.json`.

**Game-repo tools to copy as examples (not shipped here):**
- The voice builder, `~/Code/nerdy-games/riverheart/tools/voice/` (TypeScript, 180 tests with the API mocked): manifest to 48 kHz WAV plus word timings, a request-hash cache (`.raw`, "Keep .raw. It is what makes re-runs free."), a dry run, `--max-chars`, `check`, `listen-diff`, a number bank, retries. It decides nothing about a game. To use it in a new game: copy the folder, add its `voice:build` and `voice` npm scripts and its tsconfig lines, make `bin/voice-with-key.sh` load the studio key file the `elevenlabs` skill names, run `npm test`, then a `--dry-run` before anything is spent.
- `riverheart/tools/audio/import-audio.mjs` (bitexact Opus, shared files), `step-levels.mjs` (footstep levels, `--check`), `src/audio/mixer.ts`, `cues.ts`, `preload.ts`, `test/audio/voice-index.test.ts` (stale recordings), `test/browser/loading.browser.test.ts` (offline play).
- `~/ai-runs/riverheart/content/sfx/tools/sound3_steps.py` (footsteps cut from walks), `ripple2_layer.py` (sounds made in code), `~/ai-runs/riverheart/wed/granny-voice-b/tools/make_listen.py` with `mix-at-quay.mjs` (bed levels read from the game's code), `setsearch.py` (casting-set search; mind the `clean()` slip above).

## To try (not yet proven)

- A sound for each feeling and action of a character, as the user asked of Riverheart's creature (2026-11-25 00:52): not attempted; queued for a sound pass with the user, one sound at a time.
- New versions of sounds the user called corny: not attempted; the old ones serve only as known-bad controls.
- Six different designed voices in eleven_v4: the search stopped at five.
- The 2.5 bar outside its calibration: men, children, other lines, other models, other languages.
- Instant Voice Cloning a design's clean preview (`make_ivc.py`): the studio key lacks `voices_write`.
- Ending every design description with a sentence asking for a clean studio recording: the finalists measured -81 to -86 dB with it, but it was never compared without it.
- The builder's gaps: pronunciation dictionaries, `previous_request_ids`, the dialogue endpoint, streaming.
- The fix rounds' mixes were not heard again in a new film; no person has heard the fixed footsteps; there is no soft-dirt or wading step yet.
- Riverheart's monday-sound lane (commit b457aa6: four different takes for things landing together, mixes of each moment judged blind, a Chromium check of every sound command) is merged in Build 5 (9f2ed23, 2026-11-26) but no person has heard it yet. Build 5's film never goes past full scale but comes within 1.5 dB of it in 76 half-second spots, left "for the sound lane to look at" (`~/Code/nerdy-games/riverheart/checks/build-5/BUILD-5.md`, item 12).
- `blind_round.py takes --group` and `refs` (2026-11-27): proven with a stand-in only; Riverheart's own judge scripts did the same by hand.
- `finish_sfx.py loop` with several takes joined: ran on test input only. `blind_round.py`'s controls in every batch and its automatic control check: new; Riverheart checked controls by eye.
- A number for a loop's seam (sample jump and level step at the wrap): not built; loops were judged by ear at game levels.
- Whether a "no X" list itself pulls a sound toward X (Riverheart's reading of its villain rounds): never tested alone.
- Gemini 4 Neon as the listener for sound rounds: Riverheart's sound rounds used gemini-4-argon-high; its takes round used gemini-4-neon-xhigh.
