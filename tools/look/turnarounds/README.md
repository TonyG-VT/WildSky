# Turnaround tools (look checkpoint 1, job 9b, 2026-12-06)

Scripts behind the turnaround sheets and close-ups in `~/ai-runs/aetherwild-demo/look/turnarounds/`:
the four Skywright looks, Rafi, Tassel, the Skywright's gear and the sky-ferry. Run them from the repo with
the studio's Node on the PATH (`PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"`).

| File | What it does |
|---|---|
| `briefs.py OUT_DIR` | Writes every picture brief (sheets, single views, head close-ups, eyes, cloth, gear, Tassel's face options, the ferry's views, "change only this" edits) |
| `gem.zsh JOB_DIR NAME BRIEF REF...` | Starts one Gemini picture job detached (wraps `../gem_image.py`); its pictures land as `JOB_DIR/NAME-1.jpg`, its own list of misses in `NAME.result.json` |
| `split_views.mjs SHEET OUT PREFIX` | Cuts a sheet of figures side by side into one picture per figure, with each figure's box |
| `assemble_sheet.mjs OUT.png NAME=FILE...` | Lifts figures off their own backgrounds and stands them on one flat #DCDCDC plate at one height (`--height keep` keeps each size) |
| `picks.json` | Which draft was picked for each view of each piece |
| `build_sheets.mjs [PIECE...]` | Copies the picks into `sheets/<piece>/` under plain names, assembling turnarounds and strips |
| `boards.mjs [BOARD...]`, `boards_lib.mjs` | Lays the 1920x1080 boards out as web pages and renders them (and 3840x2160 copies) with Playwright |
| `diff_box.mjs BEFORE AFTER` | Where two pictures differ: proves a "change only this" edit changed only that |
| `bbox.mjs PICTURE...` | The subject's box in each picture: proves two views of one thing agree in size |
| `colour_of.mjs PICTURE x,y,w,h` | The middle colour of one material in a box, to compare it across views |
| `sample_points.mjs`, `patch_marks.mjs`, `stretch_right.mjs` | Colour chips at named points; paint stray marks on the background back to it; lengthen a tail |

Rebuild every board from the picks: `node tools/look/turnarounds/build_sheets.mjs && node tools/look/turnarounds/boards.mjs`.

## Look 5, the windmill and the new sky-ferry (the look5-windmill job, 2026-12-06)

The user's changes at look check 1: a fifth Skywright look ("A, blonde braids"), the windmill as a windmill and
watermill in one ("E's Big mill, D's fall"; "The water source is magical and bubbles up from within the island"), and
the sky-ferry redesigned (C1, its balloon raised up and back). Outputs in `~/ai-runs/aetherwild-demo/look/look5-windmill/`.

| File | What it does |
|---|---|
| `briefs.py` (look 5 added) | Look 5's sheet, views, head, eyes and cloth briefs, with her fixes (`look-5.back.fix`, `look-5.head.fix`) |
| `briefs_mill_ferry.py OUT_DIR` | Briefs for the windmill (design picture, flat views, spring A and B, the island with the water's path), the new ferry's design picture, the two style frames, and the "change only this" edits used on them |
| `picks-look5-windmill.json` | Which draft was picked for look 5, the windmill and the ferry |
| `boards_mill_ferry.mjs [NAME ...]` | The windmill's boards (design, flat views, the spring's two looks) and the ferry's (outside, views) |
| `patch_region.mjs BASE EDIT OUT --box --poly` | Puts an edited part back onto a whole picture only inside a drawn outline; prints the pixels changed inside and outside it (outside must be 0) |
| `pass_sheet.mjs SPEC.json OUT.png` | One numbered sheet of thumbnails with a title, a plain note and a call under each |

`build_sheets.mjs` and `boards.mjs` take `TURN_OUT` (and `build_sheets.mjs` `TURN_PICKS`) so a later job writes to its own
folder: `TURN_OUT=~/ai-runs/aetherwild-demo/look/look5-windmill TURN_PICKS=tools/look/turnarounds/picks-look5-windmill.json
node tools/look/turnarounds/build_sheets.mjs`, then `node tools/look/turnarounds/boards.mjs skywright-look-5-turnaround
skywright-look-5-closeups` and `node tools/look/turnarounds/boards_mill_ferry.mjs` with the same `TURN_OUT`.
