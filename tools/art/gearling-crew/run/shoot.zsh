#!/bin/zsh
# Engine pictures of a Gearling's game files at its design picture's own camera, SCALE times the design picture's
# pixels (default 6), with the studio light: the pictures that go beside the design picture, before and after a change.
#
#   zsh tools/art/gearling-crew/run/shoot.zsh SLUG WORK MODEL_DIR OUT_DIR PART...
#
# MODEL_DIR is a folder of game files (WORK/model, or a kept WORK/model-MMDD-HHMM for the "before" pictures).
# PART: one   cN-rest, the web copy at the design camera
#       six   cN-rest, cN-rest-lite (the light copy), oN-rest (the other side), fN-rest (straight in front)
#       rear  rN-left, rN-left-lite, rN-right (from behind, either side)
# The camera is WORK/engine/film-view.json's direction, lens and target at WORK/ref/camera.json's own distance.
# Pictures go to OUT_DIR/pose/NAME.png, each with its log OUT_DIR/log-NAME.txt (run/poselogs.py reads them).
set -u
slug="$1"; p="${2:A}"; model="${3:A}"; out="${4:A}"; shift 4
kit_dir="${0:A:h:h}"; lane="${kit_dir:h:h:h}"
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
cd "$lane"
mkdir -p "$out"
n="${SCALE:-6}"
view() {  # name yaw-sign(1, -1) or "front" or "rear" with a sign -> the pose's JSON and the picture's size
  /usr/bin/python3 -I - "$p" "$n" "$@" <<'PY'
import json, sys
p, n, name, where, sign = sys.argv[1:]
v = json.load(open(p + '/engine/film-view.json'))
c = json.load(open(p + '/ref/camera.json'))
yaw = {'design': v['yaw'], 'front': 0.0, 'rear': -(180.0 - abs(v['yaw'])) if v['yaw'] < 0 else 180.0 - abs(v['yaw'])}[where] * float(sign)
print(json.dumps({'camera': 'close', 'still': True, 'yaw': yaw, 'pitch': v['pitch'], 'distance': c['distance_m'],
                  'target': v['target'], 'fov': v['fov'], 'name': name}))
print(f"{c['width'] * int(n)}x{c['height'] * int(n)}")
PY
}
shot() {  # name copy where sign
  local lines; lines=("${(@f)$(view "$1" "$3" "$4")}")
  node engine-tests/gearlings/run.mjs pose "${lines[1]}" --model "$slug" --model-dir "$model" --copy "$2" --studio --size "${lines[2]}" --out "$out" > "$out/log-$1.txt" 2>&1
  print -r -- "$1 exit $? $(ls -la "$out/pose/$1.png" 2>/dev/null | awk '{print $5}')"
}
for part in "$@"; do case "$part" in
 one)
  shot "c$n-rest"       web  design 1
  ;;
 six)
  shot "c$n-rest"       web  design 1
  shot "c$n-rest-lite"  lite design 1
  shot "o$n-rest"       web  design -1
  shot "f$n-rest"       web  front 1
  ;;
 rear)
  shot "r$n-left"       web  rear 1
  shot "r$n-left-lite"  lite rear 1
  shot "r$n-right"      web  rear -1
  ;;
 *) print -r -- "unknown part: $part" ;;
esac; done
print -r -- "shoot done $(date +%H:%M:%S)"
