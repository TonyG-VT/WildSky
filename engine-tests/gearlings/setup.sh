#!/bin/zsh
# Copies the library parts this harness uses into library/ (git ignores it) and checks them against
# library.lock.json: the sky the light comes from, Rafi for the size pictures, the game clock, and the camera
# curve and camera-motion measure the films' camera moves use.
set -e
here=${0:A:h}
for id in aw-env-sky aw-rafi rh-game-clock rh-camera-curve rh-camera-motion; do
  /Users/tony.guillaro/.local/bin/library use $id $here >/dev/null
done
/Users/tony.guillaro/.local/bin/library check $here
