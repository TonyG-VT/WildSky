#!/bin/zsh
# Copies the four library entries the proof loads into engine-tests/characters/library/ with `library use`,
# the versions library.lock.json records. Run from anywhere.
set -e
here=${0:A:h}
for id in aw-skywright aw-rafi aw-trellis aw-barrel; do
  /Users/tony.guillaro/.local/bin/library use $id $here >/dev/null
done
/Users/tony.guillaro/.local/bin/library check $here
