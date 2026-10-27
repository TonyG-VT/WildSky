#!/bin/bash
# Runs a command inside the studio's sandbox for helper AIs (helper.sb.in says what it allows).
#
# Usage: tools/sandbox/run.sh [OPTIONS] WORKDIR STATE_DIR -- COMMAND [ARGS...]
#   WORKDIR    the helper's own copy of the repo, under ~/Code/nerdy-games/.helpers/
#   STATE_DIR  the helper's own sign-in and session folder (~/.kimi-code, ~/.kimi-rg-2, ...), or
#              a folder under ~/Code/nerdy-games/.helpers/ for a helper that has none
# Options:
#   --ports A-B         local ports the job may connect to (its own dev servers), at most 100
#   --allow-read PATH   one more folder or file it may read (repeatable)
#   --allow-write PATH  one more folder or file it may read and change (repeatable)
#   --env NAME=VALUE    one more environment variable for the command (repeatable)
#
# The command starts in WORKDIR with a clean environment: nothing from the caller's, a home and
# temporary folder of its own in WORKDIR.tmp (next to WORKDIR), a PATH with node, Python and the
# studio's tools, and KIMI_CODE_HOME, CODEX_HOME or CLAUDE_CONFIG_DIR when STATE_DIR is that
# tool's folder.
#
# Example: headless Kimi (account 1) on a job in its own copy:
#   tools/sandbox/run.sh ~/Code/nerdy-games/.helpers/JOB ~/.kimi-code -- \
#     ~/.kimi-code/bin/kimi -p "PROMPT" -m kimi-code/k3.1-pro --output-format stream-json
set -euo pipefail

usage() { sed -n '4,13p' "$0" | sed 's/^# \{0,1\}//' >&2; exit 64; }
die() { echo "run.sh: $*" >&2; exit 64; }
canon() {  # canon PATH: the real absolute path of an existing folder or file
  local p
  if [ -d "$1" ]; then p="$(cd "$1" && pwd -P)"
  elif [ -e "$1" ]; then p="$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")"
  else die "no such folder or file: $1"; fi
  case "$p" in *'"'*|*'\'*|*'|'*|*$'\n'*) die "unsupported character in path: $p" ;; esac
  printf '%s\n' "$p"
}

HERE="$(cd "$(dirname "$0")" && pwd -P)"
HOME_DIR="$(canon "$HOME")"
HELPERS="$HOME_DIR/Code/nerdy-games/.helpers"
PORTS=""; EXTRA_READ=""; EXTRA_WRITE=""; ENVS=()
while [ $# -gt 0 ]; do
  case "$1" in
    --ports) [ $# -ge 2 ] || usage; PORTS="$2"; shift 2 ;;
    --allow-read|--allow-write)
      [ $# -ge 2 ] || usage; p="$(canon "$2")"
      EXTRA_READ="$EXTRA_READ  (subpath \"$p\")"$'\n'
      [ "$1" = --allow-write ] && EXTRA_WRITE="$EXTRA_WRITE  (subpath \"$p\")"$'\n'
      shift 2 ;;
    --env) [ $# -ge 2 ] || usage
      case "$2" in [A-Za-z_]*=*) ENVS+=("$2") ;; *) die "--env wants NAME=VALUE" ;; esac
      shift 2 ;;
    -h|--help) usage ;;
    -*) die "unknown option $1" ;;
    *) break ;;
  esac
done
[ $# -ge 3 ] || usage
WORKDIR="$(canon "$1")"; STATE="$(canon "$2")"; shift 2
[ "$1" = "--" ] && shift
[ $# -ge 1 ] || usage

case "$WORKDIR" in
  "$HELPERS"/?*) ;;
  *) die "WORKDIR must be the helper's own copy of the repo under $HELPERS, not $WORKDIR" ;;
esac
case "$STATE" in
  "$HOME_DIR"/.kimi-code|"$HOME_DIR"/.codex|"$HOME_DIR"/.grok|"$HOME_DIR"/.gemini) ;;
  "$HOME_DIR"/.claude-rg-[0-9]*|"$HOME_DIR"/.codex-rg-[0-9]*|"$HOME_DIR"/.grok-rg-[0-9]*|"$HOME_DIR"/.kimi-rg-[0-9]*) ;;
  "$HELPERS"/?*) ;;
  *) die "STATE_DIR must be a helper's own sign-in folder or a folder under $HELPERS, not $STATE" ;;
esac

# The helper's own home and temporary folder, next to its copy of the repo.
HTMP="$WORKDIR.tmp"
mkdir -p "$HTMP/home" "$HTMP/cache" "$HTMP/npm-cache"
touch "$HTMP/npmrc"
GODOT_TEMPLATES="$HOME_DIR/Library/Application Support/Godot/export_templates"
if [ -d "$GODOT_TEMPLATES" ]; then
  mkdir -p "$HTMP/home/Library/Application Support/Godot"
  ln -sfn "$GODOT_TEMPLATES" "$HTMP/home/Library/Application Support/Godot/export_templates"
fi
USER_TEMP="$(canon "$(getconf DARWIN_USER_TEMP_DIR)")"
USER_CACHE="$(canon "$(getconf DARWIN_USER_CACHE_DIR)")"

# Every other AI account folder (account 2 and up of each tool) is off limits too.
OTHERS=""
for d in "$HOME_DIR"/.claude-rg-* "$HOME_DIR"/.codex-rg-* "$HOME_DIR"/.grok-rg-* "$HOME_DIR"/.kimi-rg-*; do
  if [ -d "$d" ] && [ "$d" != "$STATE" ]; then OTHERS="$OTHERS  (subpath \"$d\")"$'\n'; fi
done

PORT_RULES=""
if [ -n "$PORTS" ]; then
  case "$PORTS" in *[!0-9-]*|-*|*-|*-*-*) die "--ports wants A-B, for example 41000-41019" ;; esac
  A="${PORTS%-*}"; B="${PORTS#*-}"
  { [ "$A" -ge 1024 ] && [ "$B" -le 65535 ] && [ "$A" -le "$B" ] && [ $((B - A)) -lt 100 ]; } \
    || die "--ports wants A-B within 1024-65535, at most 100 ports"
  PORT_RULES="(allow network-outbound"$'\n'
  for p in $(seq "$A" "$B"); do PORT_RULES="$PORT_RULES  (remote ip \"localhost:$p\")"$'\n'; done
  PORT_RULES="$PORT_RULES  )"$'\n'
fi

PROFILE="$(mktemp "${TMPDIR:-/tmp}/helper-sandbox.XXXXXX")"
cleanup() {
  rm -f "$PROFILE"
  # Godot's file in the per-user temporary folder (helper.sb.in): a link left in its place would
  # make a later Godot export outside the sandbox write wherever the link points.
  local f
  for f in "$USER_TEMP"/tmpproject.binary*; do
    if [ -L "$f" ] || { [ -f "$f" ] && [ "$(stat -f %l "$f")" -gt 1 ]; }; then rm -f "$f"; fi
  done
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
/usr/bin/sed \
  -e "s|@WORKDIR@|$WORKDIR|g" -e "s|@STATE@|$STATE|g" -e "s|@HTMP@|$HTMP|g" -e "s|@HOME@|$HOME_DIR|g" \
  -e "s|@USER_TEMP@|$USER_TEMP|g" -e "s|@USER_CACHE@|$USER_CACHE|g" \
  "$HERE/helper.sb.in" \
  | SB_OTHER_ACCOUNTS="$OTHERS" SB_EXTRA_READ="$EXTRA_READ" SB_EXTRA_WRITE="$EXTRA_WRITE" SB_PORT_RULES="$PORT_RULES" \
    /usr/bin/awk '/^@[A-Z_]+@$/ { printf "%s", ENVIRON["SB_" substr($0, 2, length($0) - 2)]; next } { print }' \
  > "$PROFILE"

# The Command Line Tools' own folder comes before /usr/bin: Apple's launchers there (git, make,
# clang) keep a cache in the shared temporary folder, which the sandbox keeps closed.
TOOLS_PATH="$HOME_DIR/.local/share/fnm/aliases/default/bin:$HOME_DIR/.local/bin:/opt/homebrew/bin:/opt/homebrew/sbin"
TOOLS_PATH="$TOOLS_PATH:/usr/local/bin:/Library/Developer/CommandLineTools/usr/bin:/usr/bin:/bin:/usr/sbin:/sbin"
[ -d "$STATE/bin" ] && TOOLS_PATH="$STATE/bin:$TOOLS_PATH"
ENV=(HOME="$HTMP/home" USER="$(id -un)" LOGNAME="$(id -un)" SHELL=/bin/zsh TERM="${TERM:-dumb}"
  LANG="${LANG:-en_US.UTF-8}" PATH="$TOOLS_PATH" TMPDIR="$HTMP/" XDG_CACHE_HOME="$HTMP/cache"
  npm_config_cache="$HTMP/npm-cache" npm_config_userconfig="$HTMP/npmrc"
  PLAYWRIGHT_BROWSERS_PATH="$HOME_DIR/Library/Caches/ms-playwright"
  DEVELOPER_DIR=/Library/Developer/CommandLineTools GIT_TERMINAL_PROMPT=0)
case "$STATE" in
  */.kimi-code|*/.kimi-rg-*) ENV+=(KIMI_CODE_HOME="$STATE") ;;
  */.codex|*/.codex-rg-*) ENV+=(CODEX_HOME="$STATE") ;;
  */.claude-rg-*) ENV+=(CLAUDE_CONFIG_DIR="$STATE") ;;
esac
ENV+=(${ENVS[@]+"${ENVS[@]}"})

cd "$WORKDIR"
/usr/bin/env -i "${ENV[@]}" /usr/bin/sandbox-exec -f "$PROFILE" "$@"
