# The lint lists and knobs

Read this when you set up a game's rules file for the lints, add or remove a word, allow a line, or read the `--json` output of `slop-check.mjs`.

## Contents
- Setting up a game's rules
- How words match
- natural-speech.json
- slop.json: the lists
- slop.json: the knobs (`checks`)
- allow
- Rule codes in the JSON output
- What Riverheart added for its own game (evidence, not defaults)
- What the defaults do on Riverheart's lines (evidence)

## Setting up a game's rules

1. Copy `scripts/slop.json` into the game's repo (Riverheart kept its copy beside its tools, in `tools/lines/slop.json`). Edit the copy, never the file shipped in the skill: `selftest.mjs` fails if the shipped `slop.json` names speakers or allows lines, so the shipped lists stay game-free.
2. In the copy, fill in the game's knobs (below): `checks.childSpeakers`, `checks.loudSpeakers`, `checks.openerLevel`, `checks.beatIdParts`.
3. Add the game's own words where they belong. Take a word off a list when it is the game's own word for something (a place called "the realm", a creature that really is magic: the user's call), and say why in the copy's `note`.
4. Run `slop-check.mjs --rules <the copy>`. For `natural-speech.mjs`, the shipped `natural-speech.json` usually serves as is; a game that needs its own copies the file the same way and passes `--rules`. Keep every natural-speech phrase in the slop list too (the slop check is the longer of the two).

## How words match

- Whole words, any case. The last word of a phrase may end in -s, -es, -ed or -ing: "harness" catches "harnessed", and "question" catches "questioned"; "quest" does not catch "questioned".
- Curly quotes are made straight first, so "It’s not about" matches "it's not about".
- Slots (`{start}`, `{name}`, `{a..b}`) are read as the number 7, so a slot's name never matches a phrase.
- Openers: `natural-speech.mjs` checks only the start of the whole line; `slop-check.mjs` checks the start of every sentence (sentences split after `.`, `!` or `?`).
- Marks (dash, semicolon) match anywhere in the text.

## natural-speech.json

The short list, from Riverheart's rules doc (2026-11-24). Every finding fails (exit 1); nothing can be allowed.

| List | What it catches |
|---|---|
| `phrases` "praise that could go on any screen" | great job, good job, amazing work, fantastic, superstar, awesome job |
| `phrases` "a storybook word nobody says out loud" | embark, journey, quest, adventure awaits, magical, wondrous, behold, realm, unleash, harness, delve, tapestry, symphony, vibrant, bustling, nestled, whimsical, enchanting, a world of |
| `phrases` "announcing the lesson" | going to learn, let's explore, let's learn, today we're going to, today we will |
| `phrases` "poster or therapist talk" | mistakes help, brains grow, okay/ok to make mistakes, believe in yourself |
| `phrases` "a writing trick" | not just, it's not about |
| `openers` "a hype or filler opener" | alright, okay so, ok so, now let's, ready to dive in, let's get started, here we go, let's dive in (at the very start) |
| `marks` "a dash or semicolon in something spoken" | em dash, en dash, " - ", ";" |
| `exclaim` | a warning when at least `minLines` (4) lines are in the file and more than `maxShare` (0.5) of them end in "!" at every level |

## slop.json: the lists

| Key | Severity | Where it applies |
|---|---|---|
| `phrases` | error | every caption of every spoken line, and every screen text. The natural-speech lists plus more praise ("you did it", "keep it up", "well done", single words such as "amazing" or "awesome"), more storybook words ("adventure", "magic", "majestic", "once upon a time"...), more lesson announcements ("learn about", "this lesson"...), more poster talk ("you can do it", "don't give up", "growth mindset"...), and more writing tricks ("not only", "more than just") |
| `openers` | error | the start of every sentence, spoken or on screen: the natural-speech openers plus "all right", "okay!", "let's begin", "are you ready", "ready to", "get ready", "so,", "well,", "wow", "great", "awesome", "perfect", "excellent", "correct", "that's right", "you're right", "that is right" |
| `marks` | error in spoken lines, warning on screen | dashes and semicolons |
| `child` | error | lines whose speaker is in `checks.childSpeakers`: grown-up words in a child's mouth ("strategy", "method", "technique", "calculate", "therefore", "solve", "i used", "in conclusion"...) |
| `screen` | error | screen texts only: sales words ("unlock", "seamless", "personalized", "learning journey", "immersive", "powerful"...) and jargon only the team would write ("metric", "engagement", "adaptive", "analytics", "proficiency", "scaffolding", "rubric", "learner model"...) |
| `screenMarks` | error | screen texts only. Empty as shipped; a game adds marks its plan rules out |
| `warn` | warning | lines not spoken by a child: lesson talk in a character's mouth ("lesson", "learn", "skill", "practice", "correct", "the answer", "problem", "question"...) and words that read as written captions ("shall", "whom", "thus", "hence", "indeed", "furthermore", "moreover") |
| `exclaim` | (used by the file-wide warning below) | the same `minLines` and `maxShare` as natural-speech.json |

## slop.json: the knobs (`checks`)

| Knob | Shipped | What it does |
|---|---|---|
| `maxExclaimsPerLine` | 1 | warn when one line (all its captions at one level) has more "!" than this |
| `loudSpeakers` | [] | speaker ids allowed more "!" (a character whose shouting is the design's, the user's call) |
| `childSpeakers` | [] | speaker ids whose lines are a child talking: the `child` list applies to them, and `warn` and the same-opener count don't |
| `longSentenceWords` | 13 | warn on a sentence longer than this many words |
| `maxJoinsPerSentence` | 1 | warn when a sentence has more join words than this after its first word (a join word that starts the sentence opens it; it doesn't join it) |
| `joins` | and, but, so, because, then, or, while | the join words |
| `sameOpenerMax` | 3 | warn when more beats than this start with the same word |
| `openerIgnore` | i, a, the, it's, that's, you, we, he, she, they, this, what, how | first words not counted |
| `openerLevel` | "" | which level's first word counts for the same-opener check; empty means the line's `everyLevel`, else its first level with words. Riverheart used its main level |
| `beatIdParts` | 0 | how many dot-separated parts of a line id name its beat. Lines of one beat are alternatives (only one plays), so a beat counts once. 0 counts every line. Riverheart's ids were `<chapter>.<beat>.<nn>`, so it used 2 |
| `exclaimWatchShare` | 0.3 | file-wide warning when more than this share of lines end in "!" at every level (natural-speech warns only over 0.5) |

Other warnings with no knob: a question with more text after it (check the speaker isn't answering their own question), a list of three ("X, Y and Z"), an ellipsis, and on screen any "!".

## allow

```json
"allow": {
  "<line or screen-text id>": "<why the words are right as they are, in one sentence>"
}
```

It silences that id's warnings at every level, and the summary counts them as "allowed by the rules' allow list". Errors can't be allowed: reword the line, or take the word off the game's copy of the list and say why in its `note`. File-wide warnings (many "!", same opener) can't be allowed either: they ask for variety across lines. Riverheart allowed two lines, each with its reason (`tools/lines/slop.json`, 2026-11-25): a villain's line that the approved plan gives word for word (a question, then a boast); and a question followed by how to choose, which isn't the speaker answering her own question.

## Rule codes in the JSON output

`slop-check.mjs --json` gives each finding `severity`, `id`, `level` (the level name, "every level", "text" for a plain line, or the screen text's kind), `rule`, `detail` and the `text`.

| rule | severity | detail |
|---|---|---|
| `phrase` | error | the phrase |
| `opener` | error | the opener |
| `mark` | error (spoken), warning (screen) | the mark |
| `child` | error | the word |
| `screen`, `screen-mark` | error | the word or mark |
| `warn-word` | warning | the word |
| `exclaims` | warning | how many "!" |
| `question-then-more`, `list-of-three`, `ellipsis`, `screen-exclaim` | warning | (none) |
| `long-sentence` | warning | the word count |
| `many-joins` | warning | how many joins |
| `file-exclaim` | warning, no id | lines shouting / lines |
| `same-opener` | warning, no id | the word |

`natural-speech.mjs --json` gives `findings` (`id`, `level`, `kind`, `phrase`, `text`) and `warnings` (`message`).

## What Riverheart added for its own game (evidence, not defaults)

These were in Riverheart's `tools/lines/slop.json` (2026-11-24 to 11-25) and were taken out of the shipped list because they come from that game's subject or its plan. They show the kind of thing a game adds to its own copy:
- Its subject's words: "math whiz", "math time", "math skills", "let's do some math" (phrases); "math", "maths" (warn); "decompose", "compose", "addend", "sum", "equation", "number bond", "make-ten" (child).
- Its learner model's terms on screen: "bayesian", "bkt", "probability", "estimate", "representation".
- Its plan's rule against scores and comparisons on screen, as a `screen` list "a raw score or a comparison" ("percent", "percentage", "score", "accuracy", "ranked", "ranking", "leaderboard", "above average", "below average", "compared to", "better than", "worse than", "grade level", "falling behind", "ahead of other") and `screenMarks` "%". A game turns this on only if its own plan says so (the user's call).
- Its speakers: the child's speaker id (hard-coded in its script) and its villain's id in `loudSpeakers`.
- Its main level as the opener level, and its id convention as two id parts per beat.
- Two `allow` entries, each with its reason (above).

## What the defaults do on Riverheart's lines (evidence)

Run by this skill's writer on a copy of Riverheart's `content/lines` (2026-11-26: 129 lines, 184 screen texts):
- The original tools: natural-speech 4 files, 129 lines, 0 stock phrases; slop-check 7 files, 0 errors, 0 warnings, 6 allowed.
- These scripts with Riverheart's own lists and knobs put back: the same counts; and on test lines both tools could read, the same findings line for line (96 lines of output), apart from one corrected message.
- These scripts with the shipped defaults: 0 errors and 8 warnings: the 6 warnings Riverheart had reviewed and allowed (questions with more after them), and 2 same-opener warnings from alternative lines (one greeting per name the player can pick; only one plays). Setting `beatIdParts` for the game's ids clears those two.
