#!/bin/zsh
# Runs the checks on the M1 character files in art/3d/m1/characters/ and writes what they find:
#   checks/validate.json          gltf_validate.py (a reader written against the glTF 2.0 spec), every file
#   checks/khronos.json           the Khronos glTF-Validator (aetherwild/node_modules/gltf-validator), every file
#   checks/blender/NAME.json      blender_check.py: Blender 5.2's importer, its playback against the spec's, renders
#   sheets/NAME_N.jpg             the contact sheets blender_check.py renders
#   checks/feet/NAME.json         the studio foot check (tools/art/foot_check.py, a copy run from WORK_DIR) on the two
#                                 people, cut down by feet_summary.py; NAME_summary.md and NAME_spec.md are its own
#                                 reports
#   checks/climb/clearance-TAG.*  the motion proof's clearance referee (clearance_check.py, a copy run from WORK_DIR) on
#                                 the climb clips: TAG m1 is skywright.glb's, r8c-published the motion proof's own
#                                 published skywright-climb.glb, for comparison
#   checks/clips.json             clip_report.py: every clip's length and loop, sizes, sockets, Rafi's chalk, the
#                                 mantle's travel, the vis nodes, and glTF-Transform's node positions against gltf_io's
#   characters.json               write_manifest.py, from all of the above
# Usage: tools/art/m1/characters/check_all.sh WORK_DIR [validate] [khronos] [blender] [feet] [climb] [clips] [manifest]
#   WORK_DIR holds the render tiles and other in-between files; with no stage named, every stage runs.
# Blender runs only in the background (-b --factory-startup); nothing here opens the Blender app. clip_report.py runs
# inside background Blender too, only for its numpy (it reads the files with gltf_io.py, not with Blender).
set -euo pipefail
HERE=${0:A:h}
REPO=${HERE:h:h:h:h}
OUT=$REPO/art/3d/m1/characters
WORK=${1:?usage: check_all.sh WORK_DIR [stage ...]}
shift
STAGES=(${@:-validate khronos blender feet climb clips manifest})
BL=/Applications/Blender.app/Contents/MacOS/Blender
PY=(/opt/homebrew/bin/python3 -I -B)
SRC=$REPO/art/3d/source/tripo
NODEBIN=$HOME/.local/share/fnm/aliases/default/bin
# Round 8b's published climb (tag r8c), the game's own byte-identical copies of the motion proof's local/out files
R8C=$REPO/art/anim/climb/r8c
TRELLIS=$R8C/skywright-test-trellis.glb
PEOPLE=(skywright rafi)
GEARLINGS=(cubby yawn champ boing dandy nugget zoom wag hike tock)
ALL=(skywright rafi tassel $GEARLINGS)
FILES=(${ALL/#/$OUT/})
FILES=(${FILES/%/.glb})
mkdir -p $WORK $OUT/checks/blender $OUT/sheets

for stage in $STAGES; do
  case $stage in
    validate)
      $PY $HERE/gltf_validate.py $FILES --json $OUT/checks/validate.json ;;
    khronos)
      PATH="$NODEBIN:$PATH" node $HERE/khronos_check.cjs $OUT/checks/khronos.json $FILES
      PATH="$NODEBIN:$PATH" node $HERE/world_positions.mjs $WORK/world_positions.json $FILES ;;
    blender)
      rm -f $OUT/sheets/*.jpg(N)
      for name in $ALL; do
        kind=gearling
        (( ${PEOPLE[(Ie)$name]} )) && kind=person
        [[ $name == tassel ]] && kind=tassel
        extra=()
        [[ $name == skywright ]] && extra=(--trellis $TRELLIS)
        $BL -b --factory-startup --python-exit-code 1 --python $HERE/blender_check.py -- --glb $OUT/$name.glb \
          --kind $kind --name $name --sheets $OUT/sheets --tiles $WORK/tiles/$name \
          --report $OUT/checks/blender/$name.json $extra > $WORK/blender_$name.log 2>&1 \
          || { echo "blender_check failed on $name: see $WORK/blender_$name.log"; exit 1; }
        echo "blender_check $name: done"
      done ;;
    feet)
      # The studio's foot check, as the feet run's last round ran it, on the two people's own files: a copy of the
      # repo's tools/art/foot_check.py (read only), the part maps in art/3d/source/tripo/*/segment (read only).
      # The clips are the ones that stand on the floor (the trellis climbs and the held hand poses are left out);
      # mantle is Tripo's ledge climb, judged as a climb; wave_goodbye_01 is seated (the README says so).
      mkdir -p $WORK/fc_tool $OUT/checks/feet
      cp $REPO/tools/art/foot_check.py $WORK/fc_tool/foot_check.py
      for name in $PEOPLE; do
        if [[ $name == skywright ]]; then
          opts=(--parts $SRC/skywright/segment --sub 2
                --source $SRC/skywright/anim-b/tripo-out/sky-anim-b-d169bfe4/model.glb
                --actions mantle,fall,idle,jump,push,run,turn,walk --class mantle=climb)
        else
          opts=(--parts $SRC/rafi/segment --sub 2
                --actions chalk_cross,chalk_mark,chalk_write,cheer,clap,greet_01,idle,jump,look_around,run,standing_relax,turn,victory_celebration,walk,wave_goodbye_01
                --class wave_goodbye_01=seated)
        fi
        rm -rf $WORK/fc_$name
        $BL -b --factory-startup --python-exit-code 1 --python $WORK/fc_tool/foot_check.py -- $OUT/$name.glb \
          --out $WORK/fc_$name --spec $opts > $WORK/fc_$name.log 2>&1 \
          || { echo "foot_check failed on $name: see $WORK/fc_$name.log"; exit 1; }
        $PY $HERE/feet_summary.py --fc $WORK/fc_$name/foot_check.json --tool $WORK/fc_tool/foot_check.py \
          --cmd="--spec ${opts[*]//$REPO\//}" --out $OUT/checks/feet/$name.json
        cp $WORK/fc_$name/summary.md $OUT/checks/feet/${name}_summary.md
        cp $WORK/fc_$name/spec.md $OUT/checks/feet/${name}_spec.md
      done ;;
    climb)
      # The motion proof's own clearance referee (clearance_check.py, 2 mm), on the climb clips as they are in the
      # assembled skywright.glb and, for comparison, in round 8b's published skywright-climb.glb (its final tag, r8c).
      # The referee writes beside its own folder (local/out), so it runs from a copy in WORK_DIR.
      mkdir -p $WORK/mp/tools/anim $WORK/mp/local/out $OUT/checks/climb
      # the repo's referee: round 8b's once helper/climb-8b (commit 7edd825) is merged into main
      cp $REPO/tools/anim/clearance_check.py $WORK/mp/tools/anim/clearance_check.py
      $PY $HERE/climb_only.py $OUT/skywright.glb $WORK/mp/local/out/m1-skywright-climbonly.glb
      for tag clips in m1 $WORK/mp/local/out/m1-skywright-climbonly.glb r8c-published $R8C/skywright-climb.glb; do
        ( cd $WORK/mp && $BL -b --factory-startup --python-exit-code 1 --python $WORK/mp/tools/anim/clearance_check.py \
            -- --tag $tag --clips $clips --trellis $TRELLIS > $WORK/clearance_$tag.log 2>&1 ) \
          || { echo "clearance_check failed ($tag): see $WORK/clearance_$tag.log"; exit 1; }
        cp $WORK/mp/local/out/clearance-$tag.md $WORK/mp/local/out/clearance-$tag.json $OUT/checks/climb/
        head -3 $WORK/mp/local/out/clearance-$tag.md | tail -1 | cut -c1-160
      done ;;
    clips)
      $BL -b --factory-startup --python-exit-code 1 --python $HERE/clip_report.py -- --dir $OUT \
        --positions $WORK/world_positions.json --gearlings-readme $REPO/art/3d/gearlings/README.md \
        --out $OUT/checks/clips.json > $WORK/clip_report.log 2>&1 \
        || { echo "clip_report failed: see $WORK/clip_report.log"; exit 1; }
      grep '^clip_report' $WORK/clip_report.log ;;
    manifest)
      $PY $HERE/write_manifest.py --dir $OUT --out $OUT/characters.json ;;
    *) echo "unknown stage $stage"; exit 2 ;;
  esac
done
