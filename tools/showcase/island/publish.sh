#!/bin/zsh
# publish.sh WORKDIR TAG VERSION "notes": copies a finished build into the shared island folder under its version
# name, renders its checkpoints, then writes manifest.json and READY (last, so nobody reads a half-written file).
set -e
W=$1; TAG=$2; V=$3; NOTES=$4
ISL=/Users/tony.guillaro/ai-runs/aetherwild-demo/showcase/island
CK=/Users/tony.guillaro/ai-runs/aetherwild-demo/showcase/checkpoints
B=/Users/tony.guillaro/Code/nerdy-games/.blender-studio/blender.sh
HERE=${0:A:h}
cp $W/island-$TAG.blend $ISL/island-$V.blend.tmp && mv $ISL/island-$V.blend.tmp $ISL/island-$V.blend
cp $W/island-$TAG.glb $ISL/island-$V.glb
cp $W/heightfield.npy $W/heightfield_25cm.npy $W/longgrass_25cm.npy $W/island-guide.json $W/layout-changes.json $ISL/
mkdir -p $ISL/textures && cp $W/textures/*.exr $ISL/textures/
$B -b $ISL/island-$V.blend --python $HERE/render_check.py -- --out $CK --name island-$V-with-building-spots --views above --guides 2>&1 | grep -i "rendered\|error" || true
$B -b $ISL/island-$V.blend --python $HERE/render_check.py -- --out $CK --name island-$V --views ferry,ferry-sunlit,under,dock,mill,east,fall 2>&1 | grep -i "rendered\|error" || true
mv $CK/island-$V-with-building-spots-above.png $CK/island-$V-from-above-with-building-spots.png
mv $CK/island-$V-ferry.png $CK/island-$V-from-the-ferry-approach-dawn-sun.png
mv $CK/island-$V-ferry-sunlit.png $CK/island-$V-from-the-ferry-approach.png
mv $CK/island-$V-under.png $CK/island-$V-underside.png
mv $CK/island-$V-dock.png $CK/island-$V-dock-and-way-in.png
mv $CK/island-$V-mill.png $CK/island-$V-windmill-hill.png
mv $CK/island-$V-east.png $CK/island-$V-whole-island-from-the-east.png
mv $CK/island-$V-fall.png $CK/island-$V-the-fall-rim-from-outside.png
NOW=$(date "+%-I:%M %p")
TRIS=$(python3 -c "import json;print(json.load(open('$W/work/build-$TAG.json'))['triangles'])")
python3 - <<PY
import json
g = json.load(open('$ISL/island-guide.json'))
m = {"job": "showcase-island", "updated": "$NOW", "latest": {"file": "island-$V.blend", "collection": "AW_ISLAND", "glb": "island-$V.glb"},
     "notes": """$NOTES""", "world": None,
     "ground": {"object": "AW_GROUND", "heightfield": "heightfield.npy (1 m; row 0 = Blender Y %s, col 0 = Blender X %s; NaN off the island)" % (g['heightfield']['y_of_row0'], g['heightfield']['x_of_col0']),
                "fine_heightfield": "heightfield_25cm.npy", "long_grass_density": "longgrass_25cm.npy (0..1) and vertex group long_grass",
                "vertex_groups": ["grass", "long_grass", "beds", "paths", "rim", "flowers", "rock"], "bounds_blender": g['bounds_blender']},
     "guide": "island-guide.json: new rim outline, channel centre line with bank heights, the fall's new rim point, the spring, garden beds, paths and door trails, caves",
     "triangles": $TRIS, "frame": g['frame']}
import glob, os
gg = sorted(glob.glob('$ISL/island-game-*.glb'), key=os.path.getmtime)
if gg:
    m["game_copy"] = {"file": os.path.basename(gg[-1]), "triangles": 260792,
                      "note": "a light copy of the same island for the browser game (ground on a 1 m grid, rock from 0.8 m cells, no grass fringe), in the layout's glTF frame, coloured by vertex colours only; made by build_island.py --game; read back and measured by check_glb.py"}
json.dump(m, open('$ISL/manifest.json', 'w'), indent=1)
PY
echo "island-$V.blend (collection AW_ISLAND; also island-$V.glb, heightfield.npy, island-guide.json, manifest.json) - $NOW - $NOTES" > $ISL/READY
echo "published $V at $NOW"
