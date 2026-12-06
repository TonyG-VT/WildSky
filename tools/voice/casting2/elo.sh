#!/bin/zsh
# Runs el2.py with the studio's usual ElevenLabs key (the elevenlabs skill's env file), loaded only inside this one
# command in a subshell. Never prints, copies or writes the key.
here=${0:A:h}
( set -a; . /Users/tony.guillaro/.config/elevenlabs/nerdy-games.env; set +a; exec /opt/homebrew/bin/python3 -I "$here/el2.py" "$@" ) < /dev/null
