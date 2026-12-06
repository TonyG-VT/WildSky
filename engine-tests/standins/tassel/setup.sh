#!/bin/zsh
# Copies the library entries Tassel's engine test loads into engine-tests/standins/library/ with `library use`
# (the versions library.lock.json records: aw-tassel, the day sky aw-env-sky and the game clock rh-game-clock), and
# says how to install the engine and the bundler without changing package.json. Run from anywhere.
set -e
here=${0:A:h}
standins=${here:h}
for id in aw-tassel aw-env-sky rh-game-clock; do
  /Users/tony.guillaro/.local/bin/library use $id $standins >/dev/null
done
/Users/tony.guillaro/.local/bin/library check $standins
echo 'Engine and bundler (not saved in package.json): npm install --no-save playcanvas@2.24.0 esbuild@0.24.2'
