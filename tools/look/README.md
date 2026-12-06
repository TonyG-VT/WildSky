# Look tools (look checkpoint 1, 2026-12-06)

Scripts the look-art job used to make the cast picture, its close-ups and the town map. The pictures themselves are in `~/ai-runs/aetherwild-demo/look/`.

| File | What it does |
|---|---|
| `gem_image.py` | Runs one picture brief through Gemini's image tool headless and copies the pictures it made into a job folder. Gemini has no image tool of its own in a headless run: its built-in `image-generator` sub-agent has one, which takes at most three reference pictures and saves JPEGs (1376x768 wide, 848x1264 tall) into Gemini's own folder |
| `briefs.py` | Writes the briefs for the new characters (three Skywright looks, five townspeople, three background people), with the look in the plan's words shared by all of them |
| `cutout.swift` | Cuts a character out of its design picture with macOS's own subject lifting, keeping the original pixels. `--flat-grey` also keeps what the character carries on a plain grey background (a pack frame, a bag standing beside it) |
| `cast_spec.py` | The cast sheet's data: who stands where, how tall each is, what is written under each |
| `cast_sheet.mjs` | Lays the cast sheet and its close-ups out as web pages and renders them with Playwright |
| `town_map.mjs` | Draws the town map to scale from the built roost corner's measurements, with the proposed parts dashed, and renders it with Playwright |

Run from the repo, with the studio's Node on the PATH:

```
swiftc -O tools/look/cutout.swift -o WORK/bin/cutout
python3 tools/look/briefs.py WORK/briefs
python3 tools/look/gem_image.py WORK/cast/gale gale-v1 WORK/briefs/gale.txt REF1.png REF2.png
WORK/bin/cutout PICTURE.jpg WORK/cut/NAME.png --flat-grey      # prints the figure's box; collect the boxes in WORK/cut/boxes.json
python3 tools/look/cast_spec.py WORK/cut WORK/cast-spec.json
node tools/look/cast_sheet.mjs WORK/cast-spec.json WORK/sheet
node tools/look/town_map.mjs WORK/cut WORK/map
```
