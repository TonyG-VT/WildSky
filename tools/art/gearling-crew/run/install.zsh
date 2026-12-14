#!/bin/zsh
# Puts a finished build's game files where the test page reads them (WORK/model), keeping the files that were there.
#
#   zsh tools/art/gearling-crew/run/install.zsh SLUG WORK
#
# WORK/model before the install is copied to WORK/model-MMDD-HHMM (the way back). Then, from the build:
#   build/SLUG.clips.glb -> model/SLUG.plain.glb     the plain copy with its clips
#   build/rig-map.json, web/out/SLUG.glb (the web copy), web/out/SLUG.lite.glb (the light copy)
# The job's own two files stay as they are: model/reference.png (the design picture, shown in the films' side panel)
# and model/SLUG.size.json (the size the body must have: copy engine-tests/gearlings/models/digger/digger.size.json).
set -eu
slug="$1"; p="${2:A}"
for need in "$p/build/$slug.clips.glb" "$p/build/rig-map.json" "$p/web/out/$slug.glb" "$p/web/out/$slug.lite.glb"; do
  [[ -f "$need" ]] || { print -r -- "install.zsh: missing $need (run build.zsh first)"; exit 2; }
done
if [[ -d "$p/model" ]]; then
  keep="$p/model-$(date +%m%d-%H%M)"
  cp -R "$p/model" "$keep"
  print -r -- "kept the files before this install: $keep"
fi
mkdir -p "$p/model"
cp "$p/build/$slug.clips.glb" "$p/model/$slug.plain.glb"
cp "$p/build/rig-map.json" "$p/web/out/$slug.glb" "$p/web/out/$slug.lite.glb" "$p/model/"
for own in reference.png "$slug.size.json"; do
  [[ -f "$p/model/$own" ]] || print -r -- "still missing: $p/model/$own"
done
shasum -a 256 "$p/model/$slug.plain.glb" "$p/model/$slug.glb" "$p/model/$slug.lite.glb" "$p/model/rig-map.json"
