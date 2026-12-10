#!/bin/zsh
# The engine side of a Gearling's proof, in parts short enough to run one at a time (the digger's verify-part.zsh with
# the body's name and its work folder as arguments). Run from anywhere; it works in the lane this file is in.
#
#   zsh tools/art/gearling-crew/run/gate.zsh SLUG WORK checks            the 19 engine checks: plain, web and light copy
#                                                                        on WebGPU, the web copy on WebGL2, and the
#                                                                        spoiled run, which must fail in every part
#   zsh tools/art/gearling-crew/run/gate.zsh SLUG WORK films FILM...     make, check and deliver the named films
#                                                                        (blink idle face turntable moves fold clasp)
#   zsh tools/art/gearling-crew/run/gate.zsh SLUG WORK deliver FILM...   deliver films already made
#   zsh tools/art/gearling-crew/run/gate.zsh SLUG WORK sheet SPEC...     contact sheets from spec files (grid_sheet.mjs)
#
# Reads WORK/model (install.zsh) and WORK/engine/film-view.json (build.zsh). Writes WORK/checks, WORK/media (films as
# made, 1920 x 1080, with film-NAME.json) and the delivered films, 1280 x 720, in DELIVERY (default WORK/../films) as
# SLUG-NAME.mp4. A failed check does not change run.mjs's exit code, so this script reads the counts itself: the last
# line is "PART <mode> exit 0" only when nothing failed (a check the page skipped is printed with its reason). One heavy
# browser at a time: do not run two parts at once.
set -u
slug="$1"; p="${2:A}"; mode="$3"; shift 3
kit_dir="${0:A:h:h}"; lane="${kit_dir:h:h:h}"
delivery="${DELIVERY:-${p:h}/films}"
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
cd "$lane"
mkdir -p "$p/checks" "$p/media" "$delivery"
deliver() {
  /usr/bin/python3 -I - "$p" "$1" <<'PY' || return 1
import json,sys
from pathlib import Path
p,n=sys.argv[1:]
doc=json.loads((Path(p)/'media'/f'film-{n}.json').read_text())
healthy=doc['device']['isWebGPU'] and not any(doc[k] for k in ['pageErrors','consoleErrors','missing','requestsOutside'])
r=doc['result']
if not healthy or not r['shakePass'] or r['shakeExit']!=0: raise SystemExit(f'{n} film failed: {r["shake"]}')
print(n,r['frames'],r['seconds'],'shake passed')
PY
  /opt/homebrew/bin/ffmpeg -nostdin -y -loglevel error -i "$p/media/films/$1.mp4" -vf 'scale=1280:720:flags=lanczos' -an -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -movflags +faststart "$delivery/$slug-$1.mp4" || return 1
  "$HOME/.local/opt/coacd-1.0.14/bin/python" -I "$HOME/.claude/skills/build-checks/scripts/shake.py" "$delivery/$slug-$1.mp4" --json > "$p/media/shake-delivery-$1.json"
  code=$?
  print -r -- "delivered $1: shake.py exit $code: $(head -c 240 "$p/media/shake-delivery-$1.json" | tr '\n' ' ')"
  return $code
}
case "$mode" in
  checks)
    for copy in plain web lite; do
      node engine-tests/gearlings/run.mjs checks --model "$slug" --model-dir "$p/model" --copy "$copy" --out "$p/checks" > "$p/checks/checks-$copy.log" 2>&1
    done
    # the checks' own negative test (every spoiled part must fail), and the web copy again on the WebGL2 fallback
    node engine-tests/gearlings/run.mjs checks '{"spoil":true}' --model "$slug" --model-dir "$p/model" --copy web --tag spoil --out "$p/checks" > "$p/checks/checks-spoil.log" 2>&1
    node engine-tests/gearlings/run.mjs checks --model "$slug" --model-dir "$p/model" --copy web --gl --tag gl --out "$p/checks" > "$p/checks/checks-gl.log" 2>&1
    /usr/bin/python3 -I - "$p" <<'PY' || exit 1
import json,sys
from pathlib import Path
p=Path(sys.argv[1])
for filename in ['checks-plain.json','checks.json','checks-lite.json','checks-gl.json']:
 d=json.loads((p/'checks'/filename).read_text());r=d['result']
 lines=r['summary'] if isinstance(r['summary'],list) else str(r['summary']).splitlines()
 if r['failed'] or not r['allPass'] or r['passed']+r['skipped']!=19 or d['device']['isWebGPU']==(filename=='checks-gl.json') or any(d[k] for k in ['pageErrors','consoleErrors','missing','requestsOutside']): raise SystemExit(filename+' '+str(r['summary']))
 # the page skips one check only, "hold", for a rig map with no hold clip: say so, it is not a failure
 print(filename,'%d/19'%r['passed'],d['device'].get('deviceType'),*[s.strip() for s in lines if s.lstrip().startswith('SKIP')])
d=json.loads((p/'checks'/'checks-spoil.json').read_text());r=d['result']
if r.get('ok') is not True or any(d[k] for k in ['pageErrors','consoleErrors','missing','requestsOutside']): raise SystemExit('checks-spoil.json: a spoiled part passed: '+str({k:v.get('pass') for k,v in r.items() if isinstance(v,dict)}))
print('checks-spoil.json','every spoiled part failed')
PY
    ;;
  deliver)
    for film in "$@"; do deliver "$film" || exit 1; done
    ;;
  films)
    for film in "$@"; do
      node engine-tests/gearlings/run.mjs film "$film" --model "$slug" --model-dir "$p/model" --studio --view "$(cat "$p/engine/film-view.json")" --out "$p/media" > "$p/media/log-$film.txt" 2>&1
      deliver "$film" || exit 1
    done
    ;;
  sheet)
    for spec in "$@"; do node tools/art/gearling-crew/run/grid_sheet.mjs "$spec" > /dev/null || exit 1; done
    ;;
  *) print -r -- "unknown part: $mode"; exit 2 ;;
esac
print -r -- "PART $mode exit 0 $(date +%H:%M:%S)"
