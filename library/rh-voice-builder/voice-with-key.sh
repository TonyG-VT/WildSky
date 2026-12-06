#!/bin/sh
# Runs the voice builder with the studio's ElevenLabs key loaded, the way the elevenlabs
# skill's el() function does: the env file is sourced inside a subshell, so the key exists
# only in this one command's environment, where the builder reads it (ELEVENLABS_API_KEY).
# This script never prints, copies or writes the key, and it loads it only for runs that
# can call ElevenLabs: help, check, listen-diff, --dry-run and --emit-manifest runs go without it.
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
needs_key=yes
case "${1:-help}" in
  help|--help|-h|check|listen-diff) needs_key=no ;;
esac
for arg in "$@"; do
  case "$arg" in
    --dry-run|--emit-manifest|--emit-manifest=*) needs_key=no ;;
  esac
done
if [ "$needs_key" = no ]; then
  exec node "$here/main.ts" "$@" < /dev/null
fi
( set -a; . /Users/tony.guillaro/.config/elevenlabs/nerdy-games.env; set +a; exec node "$here/main.ts" "$@" ) < /dev/null
