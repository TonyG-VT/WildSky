#!/bin/zsh
# Copies the library entries the busiest scene loads into engine-tests/frametime/library/ with `library use`,
# the versions library.lock.json records. Run from anywhere.
set -e
here=${0:A:h}
for id in aw-skywright aw-rafi aw-tassel \
  aw-gearling-boing aw-gearling-champ aw-gearling-cubby aw-gearling-dandy aw-gearling-hike \
  aw-gearling-nugget aw-gearling-tock aw-gearling-wag aw-gearling-yawn aw-gearling-zoom \
  aw-world-haven-ground aw-world-far-islands aw-world-islet \
  aw-roost-frame aw-perch aw-chalk-board aw-bakery aw-trellis aw-barrel aw-dock aw-env-sky; do
  /Users/tony.guillaro/.local/bin/library use $id $here >/dev/null
done
/Users/tony.guillaro/.local/bin/library check $here
