#!/bin/zsh
# Runs el2.py with the ElevenLabs key the user made on 2026-12-06 for adding and remixing voices (Keychain item
# elevenlabs-voices-key). The key is read inside this one command and reaches only el2.py's environment; it is never
# printed, written to a file or passed to another program.
here=${0:A:h}
ELEVENLABS_API_KEY="$(/usr/bin/security find-generic-password -s elevenlabs-voices-key -w)" exec /opt/homebrew/bin/python3 -I "$here/el2.py" "$@" < /dev/null
