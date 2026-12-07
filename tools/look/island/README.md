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

## Orin's clock tower at 30 m (the clock-tower-30m job, 2026-12-06)

The user, about the passed village pictures: "But the clock \"Tower\" looks tiny / I mean it has the word tower in its
name", then "Yes, make it 30 m". These redraw boards 23 and 24 (10a and 10b) as `10a-clock-tower-30m` and
`10b-clock-tower-30m-views`, with their own small pass sheet; the old boards stay as they are. Work files are in
`OUT/work/tower30/`.

| File | What it does |
|---|---|
| `tower30_inputs.mjs [WORK]` | Makes the three reference pictures: a flat proportion guide drawn from the sizes in words (`guide-30m.png`: the 30 m tower between two 8.5 m houses and a 1.25 m child on one ground line), the passed close-ups side by side (`details.png`) and the passed square cropped to its houses (`square-houses.png`, the old tower and Bea cut off) |
| `briefs_tower30.py OUT_DIR` | The concept briefs for Gemini (front, angle, and the far views of the second wave) and their manifest; the old stocky concept is never a reference |
| `codex_tower30.py WORK CONCEPT` | The Codex prompt for the builder views at 30 m (ten pictures, among them the tower beside two of the town's houses at one scale), in codex_briefs.py's form |
| `grid.mjs IN OUT [--step] [--crop] [--scale]` | A copy of a picture with a labelled pixel grid, for reading heights by eye |
| `spec_tower30.mjs` | The two boards' words and pictures |
| `pass_tower30.mjs [OUT.png]` | The small sheet with just these two boards |
| `collect_tower30.mjs` | Copies the picks into `concepts/` and `sheets/10b-clock-tower-30m-views/` and adds their two entries to `sheets/index.json` |

`boards_island.mjs` gained three optional things for these boards (the old boards render as before): a "Kept from the
pictures you passed" list on a concept board (`kept`), row heights (`rowsH`) and tile widths (`wt`) on a views board,
and `BOARDS_OUT` to render boards somewhere else. Rebuild: `node tools/look/island/boards_island.mjs
tools/look/island/spec_tower30.mjs && node tools/look/island/pass_tower30.mjs && node tools/look/island/collect_tower30.mjs`.
