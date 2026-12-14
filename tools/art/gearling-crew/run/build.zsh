#!/bin/zsh
# One Gearling built for the game, start to finish: the full and the light copy with their clips, the fold's measure,
# the films' camera, the web export and the clips read back from the web copies. This is the digger's build of
# 10 December with the body's name and its work folder as arguments.
#
#   zsh tools/art/gearling-crew/run/build.zsh SLUG WORK        (one build at a time; three to seven minutes for the digger)
#
# Needs  tools/art/gearling-crew/SLUG.py and clips/SLUG.mjs    the body script and its clips
#        WORK/web/export.yaml                                  copy run/examples/digger/export.yaml and change the names
#        WORK/ref/camera.json                                  the design picture's camera (run/calibrate_camera.py)
# Makes  WORK/build (the plain copies with clips, rig-map.json, fold-clearance.json), WORK/raw (the baked maps and the
#        .blend files, which stay out of git), WORK/engine/film-view.json, WORK/web/out (the web and the light copy).
# Each step's log is in the folder it writes. WORK/pipeline.log gets one line a step and ends with "build done".
# The build stops at the first failed step, so the later logs are then old ones. Do not edit kit files while it runs.
# LITE_TEX (default 1024) is the light copy's bake size; CREW_THREADS (default 10) the bake's threads.
set -eu
slug="$1"; p="${2:A}"
kit_dir="${0:A:h:h}"; lane="${kit_dir:h:h:h}"
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
export AETHERWILD_BLENDER="$HOME/Code/nerdy-games/.blender-studio/blender.sh"
export CREW_THREADS="${CREW_THREADS:-10}"
cd "$lane"
kit=tools/art/gearling-crew
for need in "$kit/$slug.py" "$kit/clips/$slug.mjs" "$p/web/export.yaml" "$p/ref/camera.json"; do
  [[ -f "$need" ]] || { print -r -- "build.zsh: missing $need"; exit 2; }
done
mkdir -p "$p/build" "$p/raw" "$p/engine" "$p/web"
step() { print -r -- "$(date +%H:%M:%S) $*" >> "$p/pipeline.log"; }
for variant in full lite; do
  args=(--raw "$p/raw" --no-pictures)
  suffix=''
  if [[ "$variant" = lite ]]; then args+=(--lite --tex "${LITE_TEX:-1024}"); suffix=.lite; fi
  step "finish $variant"
  "$AETHERWILD_BLENDER" -b --disable-autoexec --offline-mode --python-exit-code 1 --python "$kit/$slug.py" -- "$p/build" "${args[@]}" > "$p/build/finish-$variant.log" 2>&1
  step "clips $variant"
  node "$kit/write_clips.mjs" "$p/build/$slug$suffix.plain.glb" "$kit/clips/$slug.mjs" "$p/build/$slug$suffix.clips.glb" --rig "$p/build/rig-map.json" --report "$p/build/clips-$variant.json" > "$p/build/clips-$variant.log" 2>&1
done
step "fold fit"
node "$kit/run/fit.mjs" "$p/build/$slug.clips.glb" "$p/build/fold-clearance.json" --rig "$p/build/rig-map.json" > "$p/build/fit.log" 2>&1
step "film view"
node "$kit/run/film_view.mjs" "$p/build/$slug.clips.glb" "$p/ref/camera.json" "$p/engine/film-view.json" --rig "$p/build/rig-map.json" > "$p/engine/film-view.log" 2>&1
step "web export"
node tools/art/export_web.mjs "$p/web/export.yaml" --cache "$p/web/cache" > "$p/web/export.log" 2>&1
for stem in "$slug" "$slug.lite"; do
  step "read back $stem"
  node "$kit/write_clips.mjs" --check "$p/web/out/$stem.glb" "$kit/clips/$slug.mjs" --rig "$p/build/rig-map.json" --tolerance web --report "$p/web/verified-$stem.json" > "$p/web/verified-$stem.log" 2>&1
done
step "build done"
# What the finish must have printed for both copies (FINISH.md, section 7), and what was built.
for variant in full lite; do
  for line in 'check every island painted +ok' 'check masks traced +ok' "^finish $slug(\.lite)?: ok"; do
    grep -a -E -m 1 -- "$line" "$p/build/finish-$variant.log" | cut -c1-200 | grep . || { print -r -- "build.zsh: finish-$variant.log has no line like '$line'"; exit 1; }
  done
done
shasum -a 256 "$p/build/$slug.clips.glb" "$p/web/out/$slug.glb" "$p/web/out/$slug.lite.glb" "$p/build/rig-map.json"
print -r -- "build done $(date +%H:%M:%S)"
