# Island reference tools (the island-refs job, 2026-12-06)

Scripts behind Highwind Haven's reference pictures: concept pictures, builder views from every side, kit sheets,
the boards and the one numbered pass-or-fail sheet. The pictures are in `~/ai-runs/aetherwild-demo/look/island-refs/`
(its README lists every board). Run from the repo with the studio's Node on the PATH
(`PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`); OUT is `ISLAND_OUT` (default the folder above).

| File | What it does |
|---|---|
| `briefs_island.py OUT/work/briefs` | Writes the 13 concept briefs (`NN-place.concept.txt`, `manifest.json`: the reference pictures for each, three at most for Gemini) and the 13 kit-sheet briefs (`*.sheet.txt`, `manifest-sheets.json`) |
| `gem_wave.py JOB_DIR BRIEF_DIR MANIFEST REF_DIR [--n 6] [--tries 2]` | Runs a wave of Gemini picture jobs (through `../gem_image.py`), at most N at once, retries a job once when it comes back with no picture, writes `wave.json` |
| `codex_concept.py WORK NAME BRIEF "REF=what it is" ...` | Wraps one concept brief as a Codex picture job (`WORK/codex-concept-NAME/prompt.md` and `ref/`) |
| `codex_briefs.py WORK JOB ...` | Writes the Codex prompts for the builder views (island, dock, bakery, clock tower, map room, houses, square, bakery room, cabin), in the windmill job's tested form |
| `codex_sheets.py WORK JOB BRIEF_DIR NAME,NAME "REF=what" ...` | Wraps several kit-sheet briefs as one Codex job |
| `start-codex.zsh WS IMAGE...`, `run-codex-fg.zsh` | Start a Codex picture job in WS with connectors off (copies of the look5-windmill job's) |
| `sky_fill.mjs IN OUT x0 y0 x1 y1 [feather]` | Clears a small mark from plain sky (a wisp of smoke) by blending the sky beside it, row by row |
| `contact.mjs OUT.jpg [--cols] [--cell] PICTURE...` | A contact sheet with file names, for a quick look |
| `spec_island.mjs` | The 35 boards: their pictures, titles, short titles, one-line purpose, words, the user's words and Claude's suggestions |
| `boards_island.mjs spec_island.mjs [NAME...]` | Renders concept boards and views boards (3840x2160 and 1920x1080), on `../turnarounds/boards_lib.mjs` |
| `pass_island.mjs [OUT.png]` | The numbered sheet, on `../turnarounds/pass_sheet.mjs` |
| `collect.mjs`, `numbered.mjs` | Copy the picks into `concepts/`, `sheets/<board>/` (with `index.json`) and `pass-sheet-in/NN-title.png` |
| `board_words.py OUT` | Pulls the boards' words into `work/board-words.md` for the slop detector |
