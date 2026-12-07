#!/bin/zsh
# Copies the library pieces the proof page loads into engine-tests/walkin-device/library/ with `library use`,
# at the versions library.lock.json records. Run from anywhere.
set -e
here=${0:A:h}
for id in aw-bakery aw-world-haven-ground aw-skywright aw-gearling-zoom aw-gearling-wag aw-gearling-hike aw-gearling-tock \
          aw-roost-frame aw-perch aw-sounds-chimes aw-env-sky; do
  /Users/tony.guillaro/.local/bin/library use $id $here >/dev/null
done
/Users/tony.guillaro/.local/bin/library check $here
