# Lines as data, reading levels, and the level checker

Read this when you set up where a game's words live, when the game has reading levels (the user's call), or when you hand changed lines to the voice work.

## Contents
- Why lines are data
- A spoken line
- Words on screen
- Slots
- Reading levels with the meaning held fixed
- The level checker: the method
- Riverheart's checker as the worked example
- Changing words the code keys on
- Freezing lines and handing changes to the voice work

## Why lines are data

In Riverheart every word a player hears or reads lived in JSON files (`~/Code/nerdy-games/riverheart/content/lines/`: four `*.lines.json` files with 129 voiced lines, and `screen.json`, `grownup.json` and `mistakes.json` with 184 screen texts, 2026-11-26). The same files fed the lints, the level checker, the read-aloud, the cold read, the voice builder (one recording per line, level and set of slot values) and the game, which picks a recording by line id, level and values. So a changed word is one diff, every check sees it, and a test can fail when a recording no longer says a line's current words (that test belongs to the voices-and-sounds skill). Words left in code are missed: Riverheart's lines lane listed the words still hard-coded in code as a problem (`~/ai-runs/riverheart/wed/done/lines.json`, 2026-11-24).

## A spoken line

The shape the lints and the read-aloud read (made-up example):

```json
{
  "id": "harbor.arrive.01",
  "speaker": "guide",
  "intent": "talk",
  "scene": "harbor",
  "example": { "start": 3, "end": 6 },
  "levels": {
    "short": { "text": ["{start} on the boat.", "{start..end}."] },
    "long": { "text": "{start} are on the boat. {start..end}." }
  },
  "note": "Why the line is there, and what is on screen when it plays."
}
```

- `id`: unique and stable. If alternatives exist (one of several plays), give them one beat in the id, such as `<chapter>.<beat>.<nn>`, and tell the slop check with `checks.beatIdParts`.
- `speaker`, `intent` (what the line does: talk, ask, help, right, miss...), `scene`: the game's own words for these.
- Text: `levels` (one entry per level, each `text` a string or a list of captions shown one after another), or `everyLevel` when every level says the same, or a plain `text` when the game has no levels. A level entry with no `text` (a picture-only level) has no words to check.
- `example`: values for the slots, used by the read-aloud and the cold read. Riverheart kept them under `item.example`; the read-aloud reads both.
- `note`: what is on screen and why the line exists. The cold read and the next writer need it.

Riverheart's full shape, with its math fields, is its schema: `~/Code/nerdy-games/riverheart/src/reading/lines/schema/lines.schema.json`.

## Words on screen

```json
{ "texts": [ { "id": "screen.start.01", "kind": "button", "where": "Start screen", "text": "Start" } ] }
```

`kind` (button, title, card, note, label...) is shown in the lint's findings. Riverheart kept buttons, presenter tools and the grown-up view in such files, with no reading levels.

## Slots

Write a slot wherever the game fills a value in: `{name}` for one value, `{a..b}` for a counted run ("3, 4, 5, 6"). Don't type a value the game supplies. The lints read every slot as the number 7, the read-aloud fills the example values, and the voice side records one clip per set of values (voices-and-sounds). Read slotted lines at their smallest and largest values too, not only the example: see the pitfall on slots in SKILL.md.

## Reading levels with the meaning held fixed

Only if the game has reading levels (the user's call; Riverheart's came from its approved learning plan). The method Riverheart proved (gate logs `~/ai-runs/riverheart/wed/notes/.voice-gate-2.log`, 2026-11-24 21:41: "check-lines: 126 lines, 0 errors, 1 warning, 240 notes"):

1. **The level table is data, not code.** One JSON file holds every level (id, name, played or not, how many sentences a caption may have, how many words a sentence, a readability formula and range if the game uses one), which words each level allows (cumulative lists), what passes at every level (names, icon words, the subject words the game teaches, and words a line declares), the marks of a chopped line, and the severity of every rule. Riverheart's file says it plainly: "Change a rule here, never in code."
2. **Lengths are warnings, never cuts.** A sentence over the level's word count is a warning to look at. Hard caps make chopped lines (see the pitfall on short levels in SKILL.md).
3. **Each line records what never changes between its levels** (`invariants`): the slots it shows, the names it says, the thing being talked about, the question it asks (word for word, or per level), and the subject words it must use. The checker fails a level that drops or adds one. This is what keeps the meaning the same while the words get simpler.
4. **Errors** (Riverheart's set, in `src/reading/lines/README.md`): a word not on the level's list and not a name, icon, taught word or declared word; a sentence that doesn't start with a capital, a numeral or a slot, or doesn't end in . ! or ?; a chopped line (an ellipsis, or a sentence ending on "the", "and", "because" and the like); a typed number or number word where a slot belongs; a slot that isn't one of the line's fields; any invariant that differs between levels. A game whose plan bans something in some lines (Riverheart's plan banned symbols and the answer in story lines) adds that as a rule with its severity.
5. **Declared words**: a line may declare a word above its level; it passes as an info note, so the writer sees every word above level in one list.
6. **Run it on every change, with the lints** (Riverheart: `npm run check:lines`, which builds, then runs the checker, natural-speech and the slop check; exit 0 clean, 1 problems, 2 could not run).

## Riverheart's checker as the worked example

Don't copy it into another game: it imports Riverheart's math engine fields and runs from its TypeScript build. Read it for the method.

- `~/Code/nerdy-games/riverheart/src/reading/lines/README.md`: what it checks and how hard, and what is missing.
- `src/reading/lines/rules/levels.json`: the level table as data, with the severity map.
- `src/reading/lines/rules/words.json`: the word lists (a starter list, not a real reading list; see "To try" in SKILL.md).
- `src/reading/lines/check.ts`: the checks; the invariants are checked in the part headed "What never changes, at this level" and after it, "Numbers and names never change between levels".
- `tools/lines/check-lines.mjs` (the command line) and `tools/lines/check-content.mjs` (the gate step that builds, then runs the checker and both lints).
- Tests: `test/reading/` (about 150 tests: checks, captions, words, schema, the command line).

## Changing words the code keys on

Proven in Riverheart's two words jobs, 2026-11-26 (`~/ai-runs/riverheart/wed/notes/monday-words.md` and `words-fix.md`):
- **A name that is also an id: add a display field, change only that.** Riverheart's lesson `name` is what `lessonById` looks a lesson up by, and a place's name is its event id. The words job gave every lesson a `plain` field in `src/ui/grown-up/grade1-map.json` (98 of them) and the places a `places` label map, and showed those in the grown-up view; ids, saves and events were untouched.
- **A title only one audience sees: give it a new id.** To change the presenter's card without touching the card every child sees, words-fix gave the presenter's card a new text (`screen.card.07`) and kept the child's ids in their own list (`EVERYONE_CARDS` in `src/ui/tools.ts`). Then check both cards on screen in the built game (SKILL.md checks table, "Words as shown").
- **A count is what is listed.** When a heading counts things, count the things the page lists, and give the count of 1 its own text ("{place}: 1 skill").
- **Changing a recorded line's words** is a voice job too: edit, re-plan and rebuild only the changed takes (voices-and-sounds skill).
- **Record every change for the user.** Both jobs wrote a list of every change, old and new, for the user (`~/ai-runs/riverheart/wed/words/changes.md` and `changes-2.md`).

## Freezing lines and handing changes to the voice work

Riverheart's lines lane, 2026-11-24 (`~/ai-runs/riverheart/wed/notes/lines.md`, `wed/done/lines.json`):
- After the pass, freeze the lines. Later changes only fix a real mistake, and each one is listed.
- Write one hand-off file of every added or changed line, against the commit the work started from: per voiced line its id, file, speaker, intent, status (added or changed), and for each level the old and new words and `changed: true` where the words differ, so the voice work re-records only those levels; the slots too, if they changed. Screen texts get their own list (added, changed, moved). Riverheart's: `~/ai-runs/riverheart/wed/lines-changed.json` (3 voiced lines added and 9 changed, so 12 to re-record; 13 screen texts added, 1 changed, 48 moved).
- Keep new lines out of play until they are recorded, so the gate's every-line-has-a-recording test stays green (Riverheart: `AWAITING_VOICE` in `src/lessons/spoken.ts` says a recorded stand-in line, or nothing, until the new one is recorded; `done/lines.json`: "a new line a bot says fails the gate until it is recorded").
