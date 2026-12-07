#!/bin/zsh
# Copies the library entries the grass test page loads into engine-tests/grass/library/ with `library use`, at the
# versions library.lock.json records (the files themselves stay out of git, as the characters proof does).
set -e
here=${0:A:h}
for id in aw-world-haven-ground aw-env-sky aw-gearling-zoom aw-gearling-wag aw-gearling-hike aw-gearling-tock; do
  /Users/tony.guillaro/.local/bin/library use $id $here >/dev/null
done
/Users/tony.guillaro/.local/bin/library check $here
