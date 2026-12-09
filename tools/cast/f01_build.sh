#!/bin/zsh
# f01_build.sh RUN NAME: her face steps (the boy's method, char-proof build/face): real eyes, cheeks and lips faired,
# the jaw's skin, the mouth inside, the 34 face keys, the face set, the control bone. Each step reads the last file.
set -u
RUN=$1; N=$2; WS=$RUN/face-$N; S=$WS/scripts
BL=$HOME/Code/nerdy-games/.blender-studio/blender.sh
step() {
  local name=$(basename $2 .py)
  $BL -b --disable-autoexec --offline-mode "$1" --python-exit-code 1 --python $S/$2 -- "${@:3}" > $WS/logs/$name.log 2>&1 \
    || { echo "FAILED: $N $2"; grep -E "Error|assert|Traceback" -A4 $WS/logs/$name.log | tail -12; exit 1; }
  grep -h -E "^(EYES|SCULPT|JAW|MOUTH|KEYS|DIALS|CONTROLS) " $WS/logs/$name.log | cut -c1-200 || true
}
step $WS/work/f00_in.blend     f20_eyes.py     --save $WS/work/f20_eyes.blend --tex $WS/work/tex
step $WS/work/f20_eyes.blend   f30_sculpt.py   --save $WS/work/f30_sculpt.blend --report $WS/work/sculpt.json
step $WS/work/f30_sculpt.blend f40_jaw.py      --save $WS/work/f40_jaw.blend --report $WS/work/jaw.json
step $WS/work/f40_jaw.blend    f45_mouth.py    --save $WS/work/f45_mouth.blend --tex $WS/work/tex
step $WS/work/f45_mouth.blend  f50_keys.py     --save $WS/work/f50_keys.blend
step $WS/work/f50_keys.blend   f60_dials.py    --save $WS/work/f60_dials.blend
step $WS/work/f60_dials.blend  f65_controls.py --save $WS/work/f65_controls.blend
echo "built $N $(date +%H:%M:%S)"
