# Look tools (look checkpoint 1, 2026-12-06)

Scripts the look-art job used to make the cast picture, its close-ups and the town map. The pictures themselves are in `~/ai-runs/aetherwild-demo/look/`.

| File | What it does |
|---|---|
| `gem_image.py` | Runs one picture brief through Gemini's image tool headless and copies the pictures it made into a job folder. Gemini has no image tool of its own in a headless run: its built-in `image-generator` sub-agent has one, which takes at most three reference pictures and saves JPEGs (1376x768 wide, 848x1264 tall) into Gemini's own folder |
| `briefs.py` | Writes the briefs for the new characters (three Skywright looks, five townspeople, three background people), with the look in the plan's words shared by all of them |
| `cutout.swift` | Cuts a character out of its design picture with macOS's own subject lifting, keeping the original pixels. `--flat-grey` also keeps what the character carries on a plain grey background (a pack frame, a bag standing beside it). If the Neural Engine refuses the model it tries the GPU, then the CPU; `--device ane\|gpu\|cpu` picks one |
| `keycut.py` | Cuts a figure out of a picture whose background is one flat colour (the boy's design sheets: grey 220,220,220, no shadow), with no Vision at all. `--crop X:Y:W:H` takes one view out of a sheet first. Every pixel more than 2 px inside the outline stays exactly as drawn; only the outline's coverage is measured and the grey taken out of it. Prints the box like `cutout.swift` |
| `cast_spec.py` | The cast sheet's data: who stands where, how tall each is, what is written under each. Look 1 is the boy's passed design sheet (`LOOK1`); looks 2 to 4 stand with their eyes level with his |
| `cast_sheet.mjs` | Lays the cast sheet and its close-ups out as web pages and renders them with Playwright, one browser per page. `LOOK_CHROMIUM_ARGS="--single-process --no-zygote"` renders from a job whose process can't reach macOS's launchd services (Chromium otherwise dies at `bootstrap_check_in`); it gave byte-identical pictures |
| `town_map.mjs` | Draws the town map to scale from the built roost corner's measurements, with the proposed parts dashed, and renders it with Playwright |

Run from the repo, with the studio's Node on the PATH:

```
swiftc -O tools/look/cutout.swift -o WORK/bin/cutout
python3 tools/look/briefs.py WORK/briefs
python3 tools/look/gem_image.py WORK/cast/gale gale-v1 WORK/briefs/gale.txt REF1.png REF2.png
WORK/bin/cutout PICTURE.jpg WORK/cut/NAME.png --flat-grey      # prints the figure's box; collect the boxes in WORK/cut/boxes.json
python3 -I tools/look/keycut.py SHEET.png WORK/cut/NAME.png --crop 0:0:642:960   # a flat-background sheet, no Vision needed
python3 tools/look/cast_spec.py WORK/cut WORK/cast-spec.json
node tools/look/cast_sheet.mjs WORK/cast-spec.json WORK/sheet
node tools/look/town_map.mjs WORK/cut WORK/map
```

The boy's look 1 swap (cast-swap job, 2026-12-06): `keycut.py ~/ai-runs/char-proof/sheets/out/look_v2.png WORK/cut/skywright-look-1-sheet.png --crop 0:0:642:960`, its box added to `boxes.json` under `skywright-look-1-sheet`, then `cast_spec.py` and `cast_sheet.mjs` as above; the 1920x1080 pictures are `ffmpeg -vf scale=1920:1080:flags=lanczos` of the 3840x2160 renders (that reproduces the look-art job's own copies byte for byte).
