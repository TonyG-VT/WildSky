# The story room's files

The story room builds a game's story and writes its lines as data. Every script in this folder reads the files below. Paths are from the game's repo root. All files are UTF-8 JSON unless they end in `.ink` or `.md`.

Words that only say what a field is for are not rules about any game: what a game is comes from its user.

## 1. `content/story/facts.json`

Every fact the story leans on, each with where it comes from.

```json
{
  "format": "story-room/facts@1",
  "facts": [
    {
      "id": "kite.maker.who",
      "kind": "person",
      "about": ["ines"],
      "text": "Ines mends kites at the shop by the pier.",
      "source": { "type": "plan", "file": "docs/plan.md", "quote": "Ines, who mends kites at the shop by the pier" },
      "status": "approved"
    },
    {
      "id": "kite.maker.why-today",
      "kind": "event",
      "about": ["ines"],
      "text": "The storm tore every kite last night, so Ines is behind this morning.",
      "source": { "type": "proposal", "by": "story-builder", "why": "the plan never says why she needs help today" },
      "status": "proposed"
    }
  ]
}
```

- `id`: unique; small letters, digits, dots and dashes.
- `kind`: one of `person`, `want`, `event`, `place`, `thing`, `rule`, `name`.
- `about`: ids of the people, places or things it is about (any strings). Optional.
- `text`: the fact in one or two plain sentences.
- `source.type`: one of `user`, `direction`, `plan`, `contract`, `design`, `proposal`.
  - Every type but `proposal` needs `file` and `quote`. `file` is a path from the repo root, or starts with `~/` or `/`. The quote must be in that file word for word (see "Finding a quote").
  - `user`: the quote must be the user's own words in a decisions log: the line it starts on must not be a "Claude's note" line (a line whose text, after any indent and list marker, starts with `Claude's note`), and must not be nested under one (a more-indented list item below a Claude's note line, up to the next line at the note's indent or less).
  - `proposal` needs `by` and `why`, and never a quote.
- `status`: `approved`, `proposed` or `rejected`.
  - A `proposal` source may have status `approved` only with an `approved` object: `{ "words": "...", "date": "YYYY-MM-DD", "file": "docs/decisions.md" }`, whose `words` are found in `file` as the user's own words.
  - Any other source type may be `approved` or `rejected`, never `proposed`.
- `note`: optional, free text.

**Finding a quote.** Read the file as text. Collapse every run of whitespace (spaces, tabs, line breaks) to one space in both the file and the quote. In the quote, the three characters ` / ` also match a line break in the file (the logs write a line break in the user's message as ` / `, so try the quote as written, and with each ` / ` standing for one space). Straight and curly quote marks and apostrophes match each other. Nothing else is fuzzy: letters, case and punctuation must match.

## 2. `content/story/names.json`

Every name a player can hear or read.

```json
{
  "format": "story-room/names@1",
  "names": [
    { "name": "Ines", "what": "the kite mender", "kind": "person", "status": "plan",
      "source": { "file": "docs/plan.md", "quote": "Ines, who mends kites" }, "say": "ee-NESS" },
    { "name": "Gull Pier", "what": "the pier", "kind": "place", "status": "proposal",
      "source": { "by": "story-builder", "why": "the plan gives the pier no name; needed once" } },
    { "name": "Sky Sprint", "what": "an old draft's name for the kite race", "kind": "thing", "status": "coined-never-approved" },
    { "name": "Wind Court", "what": "a place the plan names that the lines here must not say", "kind": "place", "status": "plan", "inLines": false }
  ]
}
```

- `status`: `user`, `decided`, `plan`, `approved-proposal`, `proposal`, `coined-never-approved` or `blocked`. Use `decided` for a name the owner explicitly chose. Cite the exact choice in the decisions log, using the same quote rules as `user`.
- `kind`: `person`, `creature`, `place`, `thing`, `title` or `other`.
- `inLines`: optional; `false` means the name is real but no line or screen text may say it.
- `say`: optional note on how to say it. `forms`: optional list of other spellings that count as this name (a plural, a short form).
- A name of several words (`Gull Pier`) is one name.

## 3. `content/story/people/<id>.json`

One card per speaker or creature.

```json
{
  "format": "story-room/person@1",
  "id": "ines",
  "name": "Ines",
  "speaks": true,
  "facts": ["kite.maker.who", "kite.maker.why-today"],
  "five": {
    "who": { "text": "...", "facts": ["kite.maker.who"] },
    "wantAndWhy": { "text": "...", "facts": [] },
    "does": { "text": "...", "facts": [] },
    "childDoes": { "text": "...", "facts": [] },
    "changes": { "text": "...", "facts": [] }
  },
  "talk": { "status": "proposed", "howLong": "...", "uses": ["..."], "never": ["..."],
            "notices": "...", "surprise": "...", "jokes": "...", "glad": "...", "worried": "..." },
  "samples": { "hello": "...", "askHelp": "...", "goodNews": "..." },
  "voice": { "age": "...", "pitch": "...", "pace": "...", "texture": "...", "energy": "...", "not": "..." },
  "body": "...",
  "remembers": [ { "what": "...", "lines": ["ines.thanks.01"] } ]
}
```

`five` holds the five answers every person needs: who they are, what they want and why, what they do about it, what the child does about them, what changes when the child succeeds. A card with `speaks: false` (a creature) needs `five`, `body` and `facts` only; `sounds` may replace `talk`.

## 4. `content/story/beats.json`

The story in order. One record per beat; small moments and reply moments are records too.

```json
{
  "format": "story-room/beats@1",
  "beats": [
    {
      "id": "pier.meet",
      "kind": "beat",
      "scene": "pier",
      "title": "Meeting Ines",
      "where": "the pier, outside the kite shop",
      "when": "morning",
      "who": ["child", "ines"],
      "what": "Ines is untangling a heap of kites and asks the child to hold a string.",
      "whyNow": "The storm was last night, and the fair is this afternoon.",
      "cause": { "type": "child", "of": "the child walks up to the shop" },
      "enters": [ { "who": "ines", "how": "she is already there, working", "why": "it is her shop" } ],
      "knows": ["the child has seen torn kites on the walk in"],
      "childDoes": "walks up; holds the string",
      "controls": "live",
      "howKnows": "Ines holds the string out and says what she needs it for.",
      "choices": [],
      "lesson": "none",
      "silentTwin": "Ines holds the string out toward the child and nods at it.",
      "camera": "the play camera",
      "talkNoControlSeconds": 0,
      "setsUp": "the string count in pier.count",
      "timeline": [
        { "line": "ines.hello.01" },
        { "pause": 1.0 },
        { "does": "the child takes the string" },
        { "line": "ines.thanks.01", "if": "the child took the string" }
      ],
      "sources": ["kite.maker.who", "kite.maker.why-today"]
    }
  ]
}
```

- `kind`: `beat`, `moment` (a small moment) or `reply` (the child picks something to say).
- `cause.type`: `child` (something the child did), `beat` (an earlier beat; `of` is its id) or `timer` (then `reason` is needed: the story's reason for the wait).
- `controls`: `live` or `off`. When `off`: `offSeconds` (a number) and `offKind` (`camera`, `fall` or `other`) are needed.
- `trip`: optional `{ "from": "...", "to": "...", "changes": "..." }` when the beat sends the child somewhere; `changes` says what is different because they went.
- `asks`: optional list of `{ "who": "ines", "what": "hold the string", "why": "her hands are full" }` for every ask a person makes of the child in the beat.
- `timeline` items, in order: `{ "line": ID, "if": "plain words", "example": { "N": "Five", "n": "five" } }` (`example` is optional: slot values for that moment, so the script shows a numbered line with the number that is true there), `{ "anyOf": GROUP, "if": "plain words" }` (the game picks one line of a group; `if` is optional on both), `{ "pause": SECONDS }`, `{ "does": "what the child or the world does" }`, `{ "controls": "off", "why": "camera" | "fall" | "other", "seconds": N }` and `{ "controls": "live" }`, `{ "reply": BEAT_ID }` (a reply moment happens here).
- A `moment` also has `trigger` (what on screen or what act of the child sets it off), `stopsPlay` (must be `false`) and `from` (`want: ...`, `habit: ...` or `math: ...`: what it comes from).
- A `reply` also has `asker` (who the child answers) and `replies`: two or three of `{ "id": "...", "intent": "...", "line": LINE_ID, "answer": [LINE_ID, ...] }`. Intents in one reply moment must all differ.
- `sources`: fact ids the beat leans on.

## 5. `content/lines/<scene>.lines.json`

Every spoken line. One record per line. The game has one reading level, so each line has plain `text`.

```json
{
  "format": "story-room/lines@1",
  "scene": "pier",
  "lines": [
    {
      "id": "ines.hello.01",
      "speaker": "ines",
      "intent": "greet",
      "scene": "pier",
      "text": "Oh, good, hands! Can you hold this for me?",
      "example": {},
      "note": "Ines is elbow-deep in kite string outside her shop as the child walks up.",
      "facts": ["kite.maker.who"],
      "source": "writer",
      "group": "ines.hello",
      "kind": "ask",
      "rev": 1,
      "direction": {
        "to": "the child", "distance": "close", "feeling": "busy, glad of help",
        "after": "the child has just walked up", "onScreen": "Ines, the heap of kites, the shop door",
        "next": "the child takes the string", "ifInterrupted": "she keeps holding the string out", "leadIn": ""
      }
    }
  ]
}
```

- `source`: `writer` (new), `plan` (wording that stood in an approved plan or contract; still gets every check) or `user` (the user's own words, never reworded).
- `group`: lines that are versions of one another share a group; the game plays one of them.
- `kind`: optional; the game's own type for the line (for example `attention`, `strategy`), read by `game_rules_lines.mjs`.
- Slots: `{name}` is filled by the game; `example` gives a value for each slot. A number is voiced whole as a word: `{N}` is the number word with a capital, for the start of a sentence ("Five!"), and `{n}` the same word in small letters ("That's five home now."). `values` (optional) lists the numbers or names a slotted line is recorded with.
- `userText`: only on `source: "user"` lines: the user's words exactly as they wrote them. `fixes`: a list of `{ "from": "...", "to": "..." }` spelling or punctuation fixes between `userText` and `text`.

`content/lines/screen.json` holds words on screen: `{ "format": "story-room/screen@1", "texts": [ { "id": "screen.start.01", "kind": "button", "where": "title screen", "text": "Start", "says": "ui.start.01" } ] }`. `says` (optional) is the id of the spoken line a button says when tapped.

`content/lines/index.json` is generated by `index_build.mjs`: `{ "format": "story-room/index@1", "lines": [ { "id", "speaker", "scene", "group", "source", "text", "hash", "file" } ] }`, sorted by id; `hash` is the first 12 hex characters of the SHA-256 of `speaker + "\n" + text`.

## 6. Scenes: `content/story/scenes/<scene>.ink` and `content/story/ink/<scene>.ink`

A scene file is ink (inkle's language) with one addition: a line that starts with `>>` names a spoken line instead of typing its words.

```
=== pier_meet ===
>> ines.hello.01
* [take the string] # did: took the string
    >> ines.thanks.01
* [walk past]
    >> ines.call-after.01 # once
- -> pier_count
```

- `>> LINE_ID` may be followed by ink tags. `>> any:GROUP` stands for "the game picks one line of this group".
- `scene_build.mjs` writes `content/story/ink/<scene>.ink` (GENERATED, never edited by hand): each `>> LINE_ID` becomes the line's text with its slots filled from `example`, then ` # speaker: SPEAKER # id: LINE_ID`, then the tags that were on the `>>` line. `>> any:GROUP` becomes the group's first line (by id order) the same way, plus ` # group: GROUP`. Every other line is copied as it is. Any `{`, `}` or `|` left in a line's text is an error (ink would read it as logic).
- A knot is named after a beat: the beat id with every `.` and `-` turned into `_`.

## 7. `tools/story/story.config.json`

Where things are, and the game's own line rules. Every script takes `--config FILE` (default `tools/story/story.config.json`) and `--root DIR` (default: the current folder).

```json
{
  "format": "story-room/config@1",
  "facts": "content/story/facts.json",
  "names": "content/story/names.json",
  "people": "content/story/people",
  "beats": "content/story/beats.json",
  "scenes": "content/story/scenes",
  "ink": "content/story/ink",
  "lines": "content/lines",
  "screen": "content/lines/screen.json",
  "index": "content/lines/index.json",
  "changes": "content/lines/changes",
  "sourceFiles": {
    "user": ["docs/decisions.md"],
    "direction": ["docs/direction.md"],
    "plan": ["docs/plan.md"],
    "contract": ["docs/slice/contract.yaml"],
    "design": ["docs/design.md"]
  },
  "designFiles": ["docs/plan.md", "docs/slice/contract.yaml"],
  "ordinaryCapitals": ["I", "OK", "Monday"],
  "pools": ["helper.hint", "helper.cheer"],
  "lineRules": {
    "minVersions": [ { "match": { "speaker": "helper", "intent": "help" }, "min": 8 } ],
    "maxWords": [ { "match": { "speaker": "helper", "kind": "attention" }, "max": 6 } ],
    "noNumbers": [ { "match": { "speaker": "helper", "kind": "attention" } } ],
    "noDigits": [ { "match": { "intent": "help" } } ],
    "banned": [ { "word": "wrong", "match": { "speaker": "helper" } } ],
    "oneSpelling": [ ["yeah", "yea", "ya"] ]
  },
  "spread": { "minGroupSize": 3, "sameOpenerShare": 0.34, "pairOverlapWarn": 0.7, "groupOverlapFail": 0.6 },
  "pacing": { "minGapSeconds": 0.6, "wordsPerSecond": 2.6,
              "maxOffSeconds": { "camera": 8, "fall": 2, "other": 8 },
              "maxRunLines": 3, "reportTalkNoActSeconds": 12 }
}
```

- `pacing.defaultGapSeconds` (optional): the pause the game leaves between two different speakers when a timeline writes none. With it set, `pacing.mjs` reports a back-to-back change of speaker only where a written pause is shorter than `minGapSeconds`.
- `pools`: groups of lines the game picks by its own rules and that no scene names (so "never used in a scene" is not a finding for them).
- A `match` object holds any of `speaker`, `intent`, `kind`, `scene`, `group`; a line matches when every field given equals the line's (or is `"*"`, which matches any line that has that field).
- `minVersions`: among matching lines, every `group` needs at least `min` lines. `maxWords`: a matching line has at most `max` words (a slot counts as one word). `noNumbers`: no digit, no number word (zero to twenty, thirty, forty, fifty, sixty, seventy, eighty, ninety, hundred) and no slot. `noDigits`: no digit characters (slots are fine). `banned`: the word, whole and in any case, in a matching line. `oneSpelling`: only the first spelling of each list may be written, in any line or screen text.
