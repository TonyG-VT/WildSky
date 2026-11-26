# Prompts for listeners

The prompts Riverheart's listening jobs used, made general. Fill each `<...>` from the game's own documents and the
user's words, never from this file. Every prompt ends with the studio's two safety lines (last section).

Prompts built into the scripts (read them there):
- `voice_judge.py same`: are A and B the same person? "Be strict: if they could pass for one person, say same."
- `voice_judge.py anchor`: the `--ask` question, A against B, both orders.
- `blind_round.py takes`: which take sounds most like a real person saying it in that moment, and is it "said" or "read".
- `blind_round.py sounds`: rate (the plan's questions) or classify (the plan's answers), with controls.

## Running a Gemini listener (the ai-team skill has the current model and form)

- Put the prompt in `prompt.md` in a throwaway folder that holds only the files to hear (and a .txt that names them),
  then from that folder: `nerdy ai-accounts gemini 1 -p "$(cat prompt.md)" --model <Gemini's top model> --mode
  accept-edits --output-format json < /dev/null > gemini.json 2> gemini.err`. The answer is the `response` field.
  `blind_round.py run` does this for every batch at once, with a timeout.
- Say "Read files only: do not run any shell command." In plan mode Gemini has ended runs with an empty answer after a
  refused command (ai-team roster). Riverheart's sound rounds ran in plan mode and its casting rounds in accept-edits.
- Ask for JSON in a given shape, one entry per file, so a script can read it.
- Name files at random and give no hint of which is new, old, wanted or a control.

## Audition (casting candidates on the same lines)

From `~/ai-runs/riverheart/voice-judge/auditions-prompt.md` (2026-11-24):

```
You are casting voices for <the game, in a sentence from its own documents>. Listen to every .wav file in this folder
(clips.txt lists each file, the character, the option letter and the exact words). Read files only: do not run any
shell command.

The rule for every voice: <the user's rule, in their words; Riverheart's: it must sound like a real person talking, not
reading. No announcer or kids'-TV-host voice, no sing-song, no over-acting.>

The characters:
- <id>: <who they are and how they sound, from the game's cast list and the user's words>
...

For each character, pick the best option and rank all its options, with one or two plain sentences on why. Then for
every file, say "said" if it sounds like a real person saying it, or "read" if it sounds read aloud, announced,
sing-song or over-acted, with a short reason. <Any one question the user's words call for, such as whether a take could
frighten the players.>

Answer with JSON only, in this shape:
{"picks": {"<id>": {"best": "A", "ranking": ["A","B"], "why": "..."}, ...}, "files": {"<file>": {"verdict": "said", "why": "..."}, ...}}
```

A listener given the brief forgives what a blind one hears (a villain line passed this audition and was heard blind as
over-acted), so follow it with at least one blind round (`blind_round.py takes`) before the user hears it.

## Film listen-back (the whole game with its sound)

From `~/ai-runs/riverheart/voice-judge/film-wed/prompt.md` (2026-11-24). Put the film's parts and `parts.txt`
(`film_parts.py`) in the folder.

```
This folder holds a film of <the game, in a sentence>, played straight through once with its own sound: <what it has:
voices, sound effects, music, beds>. It is cut into parts, in order: parts.txt says where each part starts in the whole
film and which chapters it holds. <If the picture is a stand-in: The picture is a stand-in, so don't judge the picture,
only the sound and how it fits what happens on screen.> Read files only: do not run any shell command.

Who speaks: <each speaker in a few words, from the game's cast list>.

Watch and listen to every part, all the way through, as a person in the room would hear it on <the device the game is
for>. Then answer, giving each finding its time in the whole film (m:ss, adding the part's start from parts.txt):

1. The voice against the music and the beds. Can every line be heard clearly over them? Where does a bed cover a voice,
   or sit too loud or too quiet?
2. <If the game counts or reads numbers aloud: Does the counting sound like a person counting? Is the pace right? Does any
   number run into the next, or get cut off? Does what happens on screen land on the numbers?>
3. <One line or moment the user cares about, quoted, with the question their words raise.>
4. Loudness from chapter to chapter. Does any chapter, or any one sound, jump out louder or drop quieter than the rest?
5. Every line that sounds read aloud, announced like a TV host, sing-song, flat or over-acted, rather than said by a real
   person in the moment. Quote its words and say why. Be strict: <the user's rule>.
6. Anything else wrong with the sound: a glitch, a click, a cut-off word, two voices talking at once, a long silence, a
   sound that doesn't fit what happens.

Answer in Markdown, with one heading per question ("## 1. ..." and so on), short bullet points, each starting with its
time. If a question has no problems, say so in one line. End with "## Top fixes": the five things most worth fixing,
most important first, each with its time.
```

Check what it says about who is speaking against the data: on another studio film Gemini called two lines spoken by one
voice id two different narrators, while its time-coded findings (mid-word cuts, silent gaps, two clips playing at once)
all checked out against the recordings (ai-team roster, 2026-10-30).

## Safety lines (end every listener prompt with them)

```
Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender
bridge) or to any local server you did not start yourself.
```
