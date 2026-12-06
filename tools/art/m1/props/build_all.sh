#!/bin/sh
# Rebuild every M1 shared prop and the walkable bakery, render them for review, check them and write the manifest
# (art/3d/m1/props/props.json). Blender runs in the background only. From anywhere:
#   sh tools/art/m1/props/build_all.sh
# M1_PROPS_WORK may name a work folder for in-between files (default: a folder in the temporary folder).
# About 3 minutes: the renders and the manifest's Brotli sizes take most of it.
set -e
cd "$(dirname "$0")/../../../.."
B="/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 --python"
PY=/Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13
export PYTHONDONTWRITEBYTECODE=1
for s in textures perch collision_post trellis roost_frame chalk_board barrel dock; do
  $B "tools/art/m1/props/$s.py"
done
$B tools/art/m1/props/bakery/build_c.py
for spec in tools/art/m1/props/render_specs/*.json; do
  $B tools/art/m1/props/render.py -- "$spec"
done
$PY -I tools/art/m1/props/checks.py
$PY -I tools/art/m1/props/report.py
