#!/bin/zsh
# Engine proof 1, characters: every part, then every film, then the report. Each part runs in its own fresh
# Chromium (channel 'chromium', WebGPU); results go to engine-tests/characters/out/. Heavy runs wait until the
# Mac's load average (1 minute) is under 8, as the studio's rule for shared Macs says.
#   zsh engine-tests/characters/run-all.sh [parts|films|report|all]   (from the repo root)
set -u
here=${0:A:h}
root=${here:h:h}
export PATH="$HOME/.local/share/fnm/aliases/default/bin:$PATH"
cd $root
what=${1:-all}

calm() { timeout 900 bash -c 'until [ "$(sysctl -n vm.loadavg | awk "{print int(\$2)}")" -lt 8 ]; do sleep 15; done' || true; }
part() { echo "----- $*"; node $here/run.mjs "$@" > /dev/null 2>&1; echo "exit $?"; }

if [[ $what == parts || $what == all ]]; then
  zsh $here/setup.sh > /dev/null
  part p1_load
  part p1_faithful '{"id":"skywright"}' --tag skywright
  part p1_faithful '{"id":"rafi"}' --tag rafi
  part p1_faithful '{"id":"skywright","lean":true}' --tag skywright-lean
  part p1_faithful '{"id":"rafi","lean":true}' --tag rafi-lean
  part p1_gpu
  calm; part p1_cost '{"seconds":10}'
  part p2_slopes '{"id":"skywright"}' --tag skywright
  part p2_slopes '{"id":"rafi"}' --tag rafi
  part p2_slopes '{"id":"sky_full"}' --tag sky_full
  part p2_slopes '{"id":"rafi_full"}' --tag rafi_full
  part p2_slopes '{"id":"rafi","shareFrom":"skywright","slopes":[0],"clips":["idle","walk"]}' --tag rafi-shared
  part p2_slopes '{"id":"skywright","shareFrom":"rafi","slopes":[0],"clips":["idle","walk"]}' --tag skywright-shared
  part p3_climb '{}'
  part p3_climb '{"fps":30}' --tag keys
  part p4_push '{"id":"skywright"}' --tag skywright
  part p4_push '{"id":"rafi","shareFrom":"skywright"}' --tag rafi-shared
  part p5_mantle '{"id":"skywright"}' --tag skywright
  part p5_mantle '{"id":"rafi","shareFrom":"skywright"}' --tag rafi-shared
  part p6_shared '{}'
  part p1_load --browser webkit
fi
if [[ $what == films || $what == all ]]; then
  for f in rigs slopes climb barrel mantle shared; do calm; part film $f; done
fi
if [[ $what == report || $what == all ]]; then
  node $here/report.mjs
fi
