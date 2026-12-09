#!/bin/zsh
# f03_keys.sh RUN NAME: the face's keys, face set and control bone again, from the mouth step's file
set -u
RUN=$1; N=$2; WS=$RUN/face-$N; S=$WS/scripts
BL=$HOME/Code/nerdy-games/.blender-studio/blender.sh
step() {
  local name=$(basename $2 .py)
  $BL -b --disable-autoexec --offline-mode "$1" --python-exit-code 1 --python $S/$2 -- "${@:3}" > $WS/logs/$name.log 2>&1 \
    || { echo "FAILED: $N $2"; grep -E "Error|assert|Traceback" -A4 $WS/logs/$name.log | tail -8; exit 1; }
  grep -h -E "^(KEYS|DIALS|CONTROLS) " $WS/logs/$name.log | cut -c1-160 || true
}
step $WS/work/f45_mouth.blend  f50_keys.py     --save $WS/work/f50_keys.blend
step $WS/work/f50_keys.blend   f60_dials.py    --save $WS/work/f60_dials.blend
step $WS/work/f60_dials.blend  f65_controls.py --save $WS/work/f65_controls.blend
echo "keys built $N $(date +%H:%M:%S)"
