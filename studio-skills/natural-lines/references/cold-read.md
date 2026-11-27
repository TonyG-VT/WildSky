# The cold read: one outside read by a different AI

Read this when you reach step 7 of SKILL.md, or when a few lines changed after the cold read and need the short fix-round read.

## What it is for

A different AI, one that has never seen the game, reads every word and says which lines sound machine-written or like nothing a real person would say. It catches what the lints can't: a line that contradicts what is on screen, a level that turned into shorthand, insider words, a slot that breaks its sentence. Riverheart ran it once on everything, with no second round (`~/Code/nerdy-games/riverheart/docs/NATURAL-SPEECH.md`, 2026-11-24), and once more in a short form on a fix round's changed lines.

Evidence:
- Full read: Gemini (`gemini-4-argon-high`, read-only plan mode, through `nerdy ai-accounts gemini 1`), 2026-11-24 about 18:03, about 4 minutes. Input `~/ai-runs/riverheart/cold-read-job/prompt.md` (281 rows: every line at every level, the screen words, the grown-up view), raw answer `out.json` there, write-up `~/Code/nerdy-games/riverheart/content/cold-read.md`.
- Fix-round read: Codex (`gpt-6-astra`, reasoning ultra, `-s read-only`), 2026-11-25 about 21:13, on six versions of two changed lines: `~/ai-runs/riverheart/wed/story-fix1/coldread/` (prompt.md, answer.md, codex.log).
- Two more fix-round reads, both Gemini (`gemini-4-neon-xhigh`, plan mode, everything in the prompt), 2026-11-26: the first words job's changed lines and grown-up page (17:58 to 18:03, `~/ai-runs/riverheart/wed/monday-words/coldread/`), and the second's (19:30, 2.5 minutes, `~/ai-runs/riverheart/wed/words-fix/coldread/`).

## Who reads it, and how to run it

- A different model from the one that wrote the lines, through the ai-team skill (its `roster.md` has the exact commands). Read-only: Gemini with `--mode plan`, or Codex with `-s read-only`.
- Put the lines in the prompt itself. The ai-team roster found (2026-10-26) that read-only helpers can fail to open attached files; Riverheart's cold read had everything in the prompt.
- One read of everything. When lines change later, send only the changed lines with the fix-round variant below, not the whole script again.

## Building the input

Riverheart's input was put together by hand (no script was kept). `scripts/readaloud.mjs` writes every line at every level with the example values filled in, which is most of it. Lay it out like this:

1. One paragraph: what the game is in one phrase and who plays it (age), that every line is spoken aloud in the character's voice and shown as a caption, what the reading levels are in plain words and which one is the main one. Then these two sentences, word for word when they apply: "Where a level says the same as <main level>, it isn't repeated." and "Numbers come from the game; example numbers are shown."
2. "Who speaks:" then one sentence per speaker, taken from the game's own design (the user's call). Don't add traits the design doesn't give.
3. One section per chapter or scene: `## <name>. <one or two sentences on what happens and what is on screen>`. Then each line as `<id> (<speaker>): <main level text>`, with each other level on its own indented row, `    <Level name>: <text>`, only where it differs.
4. `## Words on screen (not spoken): ` then a short list of what they are (start screen, buttons, cards, grown-up view), and "{braces} are filled in by the game." Then each text as `<id> (<kind>): <text>`.
5. A line with `---`.
6. The question, word for word.
7. The helper rules every studio helper gets, word for word.

Why the scene sentences matter: the read's best catches in Riverheart were lines that didn't fit what happens (see "What it caught" below). A read of bare lines can't see that.

## The template (full read)

Words in `<angle brackets>` are yours to fill in. Everything else is word for word from `~/ai-runs/riverheart/cold-read-job/prompt.md`, where general.

```
<What the game is, in one phrase> (<who plays it: age>). Every line below is spoken aloud in the character's voice and shown as a caption. Each line is written at <n> reading levels: <main level> is the main one<, and anything else the main level's recording is used for>; <each other level, and who it is for>. Where a level says the same as <main level>, it isn't repeated. Numbers come from the game; example numbers are shown.

Who speaks: <Speaker>, <one sentence from the game's design>. <Speaker>, <one sentence>. <The player, if the game gives the player voiced choices: one sentence on how they are picked>.

## <Chapter or scene>. <What happens, in one or two sentences.>

<id> (<speaker>): <main level text>
    <Level>: <text, only where it differs>
...

## Words on screen (not spoken): <what they are>. {braces} are filled in by the game.

<id> (<kind>): <text>
...

---

Which of these lines sound like a machine wrote them, or like no real person would say them? Quote each one and say why.

Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself.
```

## The fix-round variant (a few changed lines)

Word for word from `~/ai-runs/riverheart/wed/story-fix1/coldread/prompt.md`, where general. Give each line what has just happened and where, since there is no scene list.

```
These are lines from <what the game is> for <who plays it: age>. <Speaker> is <one sentence>; <who they talk to>. Each line is written at <n> reading levels (<the shortest level> is the shortest; a slash marks where one caption ends and the next begins). <Speaker> says the words out loud, and the captions show them.

Line 1. <What has just happened, where the player is, and what is on screen.>
- <Level>: "<text> / <next caption>"
- <Level>: "<text>"

Line 2. <...>

Which of these lines sound like a machine wrote them, or like no real person would say them? Quote each one and say why. If every line sounds like something a real person would say, say so plainly. Keep the answer short.

Do not start other AI tools or agents (your own built-in sub-agents are fine). Do not connect to port 9876 (the Blender bridge) or to any local server you did not start yourself.
```

The added sentence ("If every line sounds like something a real person would say, say so plainly. Keep the answer short.") gave a two-sentence answer in Riverheart's fix round, instead of a list of small doubts.

Write each line's scene sentences the way words-fix did: what has just happened, where, what is on screen at that moment, and what comes before the line ("Bea says this as the lamp comes on, before any dot lights."). That is how its read could say "Each lit dot is a rider" was wrong "especially before any dots have lit up". Screen words can go after the lines in the same prompt, each with where it shows and who sees it ("Words on screen for the grown-up running a demo of the game (a menu of its chapters, in order): ..."). Put every suggested wording in too, the lead's included: that line was the lead's own suggestion (`~/ai-runs/riverheart/wed/notes/words-fix.md`, 2026-11-26).

## Writing up the result

Save it beside the lines (Riverheart: `content/cold-read.md`), in this order:

1. Who read it (model, mode, date, minutes), what it was given and where its input and raw answer are, and the question word for word.
2. **What I changed (fair points)**: a table `| Line | Before | After |`, with a few words on why where it isn't obvious.
3. **What I kept, and why**: one bullet per point not taken, with the reason. The usual reason is that the user's approved design says it that way: the cold read judges words, and the design is the user's call.
4. Lines added after the read, and that they passed the read-aloud and the lints.
5. The AI's whole answer, unedited.

Then fix the fair points once. Riverheart ran no second full read (`~/ai-runs/riverheart/wed/done/lines.json`: "As the job said, no second cold read").

## What it caught in Riverheart (evidence, 2026-11-24, `content/cold-read.md`)

Use these as the kinds of thing to look for while writing too:
- A line that does two different things in one breath: a captain said she would "count the empty seats" and then counted on from the number aboard. The read called it two ways of counting in one sentence. Its best catch.
- A line that doesn't match what happens on screen: "Ripple copied you" for an action the child never did; the read said the design document's rule had leaked into the dialogue.
- A short reading level turned into shorthand: "A dot is a rider" ("robotic controlled-vocabulary compression") became "Each dot is a rider".
- Menu commands in a character's mouth: "Pick a color for it" said to a newborn creature ("bark UI wizard commands").
- Word-for-word opposites nobody says: "a full seat" as the opposite of "an empty seat".
- Template slots that break their sentence: "How: counted on." and "Possible mix-up: said the first number (1 of 2)". The fix made every slot fill read as a whole sentence.
- Grown-up text in spec shorthand ("right with no help"), state names shown as headers, and the "This is X, not Y" contrast that reads as machine-written.

And in the fix rounds of 2026-11-26 (`wed/monday-words/coldread/answer.md`, `wed/words-fix/coldread/answer.md`; write-ups in `content/cold-read.md`):
- Changed: a clipped label in a character's mouth, "Each lit dot is a rider" ("sounds like a UI state label"), now "Each dot that lights up is a rider."
- Changed: a phrase missing its object, "uses a quicker way" (to do what?), with one thing called three names in two sentences ("a quicker way", "the move", "that skill"), now "a quicker way to solve a problem".
- Changed: skill names that read as verb phrases ("Adding story problems to 10") or teacher shorthand ("Story problems with a missing start, to 20"), about 50 in all.
- Kept in the first round, changed in the second: a slot swapped into a frame where it no longer fits, "7 on the lamp" copied from "7 on the ferry"; now "7 lit up."
- Kept, with reasons in the write-up: a frame that names its subject twice ("Making ten: ... when your child masters making ten", which the lead asked for), "Story Problems" and "Balance Scale" as places on a village map, and "Counting past 100, up to 120".

It also called the user's own line a "Forced edutainment/AI-style pun". Lines the user wrote stay as they wrote them: list the point under "What I kept, and why".

## What it missed

The fix-round read passed "There are 8 riders on the ferry. 5 more are waiting on the dock. / How many in all?" (answer.md: "All six versions sound like something a real person would say"). Recorded, every take of that line was heard as "a math word problem being read aloud" (`~/ai-runs/riverheart/voice-judge/retakes-fix1story`, set s04, 2026-11-25 21:15). A text read can't hear cadence. For spoken lines the blind listen is the last check (SKILL.md step 8).
