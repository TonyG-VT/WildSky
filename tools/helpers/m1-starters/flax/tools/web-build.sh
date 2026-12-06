#!/bin/bash
# Flax Engine 1.13: headless Web build (Game Cooker) on this Mac, with a watchdog.
#
# Usage:
#   web-build.sh <project-folder> [Preset.Target]          cook the game for Web (default target: Development.Web)
#   web-build.sh --clean <project-folder> [Preset.Target]  same, after clearing the Game Cooker cache (-clearCooker)
#   web-build.sh --check <project-folder>                   only start the editor headless, load the project, exit
#
# The project's "Content/Settings/Build Settings.json" needs a target with "Platform": 16 (Web).
#
# Optional environment:
#   FLAX_TIMEOUT  seconds before the editor is killed (default 3600 for a build, 900 for --check)
#   FLAX_EDITOR   editor binary (default: the Development editor inside ~/Applications/Flax/FlaxEditor.app)
#   FLAX_HOME     HOME given to the editor process (default CLONE.tmp/flax/editor-home)
#   FLAX_RUNS     folder for the editor's HOME, temporary files and logs (default CLONE.tmp/flax, where CLONE is
#                 the git clone the project is in: CLONE.tmp sits next to the clone and is outside git)
#
# Exit codes: the editor's own (0 = OK, 1 = build failed), 2 = setup problem,
#             124 = killed after FLAX_TIMEOUT, 125 = killed because it hung after a fatal error.
#
# Everything below is set for this script's own processes only; no shell profile is touched.

set -u

MODE=build; CLEAN=0
while [ $# -gt 0 ]; do
  case "$1" in
    --check) MODE=check; shift ;;
    --clean) CLEAN=1; shift ;;
    *) break ;;
  esac
done
if [ $# -lt 1 ]; then echo "usage: web-build.sh [--clean | --check] <project-folder> [Preset.Target]" >&2; exit 2; fi
PROJECT="$(cd "$1" 2>/dev/null && pwd -P)" || { echo "No such folder: $1" >&2; exit 2; }
TARGET="${2:-Development.Web}"
case "$PROJECT$TARGET" in *\"*) echo "The project path and target name may not contain a double quote." >&2; exit 2 ;; esac
ls "$PROJECT"/*.flaxproj >/dev/null 2>&1 || { echo "No .flaxproj file in $PROJECT" >&2; exit 2; }

# The git clone the project is in; the editor's own HOME, temporary files and logs go next to it, in CLONE.tmp.
CLONE="$PROJECT"; while [ "$CLONE" != / ] && [ ! -e "$CLONE/.git" ]; do CLONE="$(dirname "$CLONE")"; done
[ "$CLONE" != / ] || { echo "The project isn't inside a git clone." >&2; exit 2; }
RUNS="${FLAX_RUNS:-$CLONE.tmp/flax}"
FLAX="${FLAX_EDITOR:-$HOME/Applications/Flax/FlaxEditor.app/Contents/Binaries/Editor/Mac/Development/FlaxEditor}"
if [ "$MODE" = check ]; then TIMEOUT="${FLAX_TIMEOUT:-900}"; else TIMEOUT="${FLAX_TIMEOUT:-3600}"; fi
FATAL_GRACE=20
[ -x "$FLAX" ] || { echo "Flax editor not found: $FLAX" >&2; exit 2; }

# .NET 10 SDK, installed for this user only in ~/.dotnet.
# Flax Editor and Flax.Build look in $DOTNET_ROOT first, else /usr/local/share/dotnet (not used here).
export DOTNET_ROOT="$HOME/.dotnet"
export PATH="$DOTNET_ROOT:$PATH"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 DOTNET_SKIP_FIRST_TIME_EXPERIENCE=1
export DOTNET_GENERATE_ASPNET_CERTIFICATE=false DOTNET_ADD_GLOBAL_TOOLS_TO_PATH=false
ls -d "$DOTNET_ROOT"/sdk/10.* >/dev/null 2>&1 || { echo "No .NET 10 SDK in $DOTNET_ROOT/sdk (Flax needs the .NET 10 SDK)." >&2; exit 2; }

# Emscripten 5.0.4 in ~/emsdk. Flax reads EMSDK; the cooker runs $EMSDK/upstream/emscripten/tools/file_packager.
set +u
source "$HOME/emsdk/emsdk_env.sh" >/dev/null 2>&1
set -u
if [ -z "${EMSDK:-}" ] || [ ! -x "$EMSDK/upstream/emscripten/emcc" ]; then echo "Emscripten not found (expected ~/emsdk)." >&2; exit 2; fi

# The editor runs with its own HOME and TMPDIR in RUNS, so its per-user files stay out of ~/Library.
# A "noTracking" file in <HOME>/Library/Application Support/Flax turns off the editor's anonymous analytics.
FLAX_HOME="${FLAX_HOME:-$RUNS/editor-home}"
FLAX_TMP="$RUNS/editor-tmp"
mkdir -p "$FLAX_HOME/Library/Application Support/Flax" "$FLAX_TMP" "$RUNS/logs"
touch "$FLAX_HOME/Library/Application Support/Flax/noTracking"

# Flax joins argv with plain spaces and reads a value that starts with "/" as a new switch, so
# -project "/path" fails on macOS ("Missing project path."). The value is passed as -project="/path"
# with literal quotes, which Flax's parser reads up to the closing quote (spaces in the path are fine).
ARGS=(-std -headless -mute -null "-project=\"$PROJECT\"")
[ "$CLEAN" = 1 ] && ARGS+=(-clearCooker)
if [ "$MODE" = check ]; then ARGS+=(-exit); else ARGS+=(-build "\"$TARGET\""); fi

STAMP="$(date +%Y%m%d-%H%M%S)"
if [ "$MODE" = check ]; then LOG="$RUNS/logs/editor-check-$STAMP.log"; else LOG="$RUNS/logs/web-build-$STAMP.log"; fi
echo "Mode:    $MODE"
echo "Project: $PROJECT"
[ "$MODE" = build ] && echo "Target:  $TARGET"
echo "Editor:  $FLAX"
echo ".NET:    SDK $(dotnet --version 2>/dev/null) in $DOTNET_ROOT"
echo "EMSDK:   $EMSDK ($(cat "$EMSDK/upstream/emscripten/emscripten-version.txt" 2>/dev/null | tr -d '"'))"
echo "HOME:    $FLAX_HOME (editor process only)"
echo "Timeout: ${TIMEOUT}s   Log: $LOG"
echo "----------------------------------------------------------------"

START=$(date +%s)
set -m   # job control: the editor gets its own process group, so a kill also stops Flax.Build/emcc children
(
  cd "$PROJECT" || exit 2
  export HOME="$FLAX_HOME" TMPDIR="$FLAX_TMP/"
  exec "$FLAX" "${ARGS[@]}"
) </dev/null >"$LOG" 2>&1 &
EPID=$!
set +m

OFF=0; FATAL_AT=""; REASON=""
while kill -0 "$EPID" 2>/dev/null; do
  sleep 2
  SIZE=$(stat -f %z "$LOG" 2>/dev/null || echo 0)
  if [ "$SIZE" -gt "$OFF" ]; then tail -c +"$((OFF + 1))" "$LOG" | head -c "$((SIZE - OFF))"; OFF=$SIZE; fi
  NOW=$(date +%s)
  if [ -z "$FATAL_AT" ] && grep -q -E '\[Fatal\]|Critical error!' "$LOG" 2>/dev/null; then
    FATAL_AT=$NOW
    echo ">>> Fatal error in the log; the editor will be stopped in ${FATAL_GRACE}s if it has not exited."
  fi
  if [ -n "$FATAL_AT" ] && [ $((NOW - FATAL_AT)) -ge "$FATAL_GRACE" ]; then REASON=fatal; break; fi
  if [ $((NOW - START)) -ge "$TIMEOUT" ]; then REASON=timeout; break; fi
done

if [ -n "$REASON" ]; then
  echo ">>> Stopping the editor and its child processes ($REASON, after $(( $(date +%s) - START ))s)."
  kill -TERM -- "-$EPID" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do kill -0 "$EPID" 2>/dev/null || break; sleep 1; done
  kill -KILL -- "-$EPID" 2>/dev/null
fi
wait "$EPID" 2>/dev/null
RC=$?
SIZE=$(stat -f %z "$LOG" 2>/dev/null || echo 0)
[ "$SIZE" -gt "$OFF" ] && tail -c +"$((OFF + 1))" "$LOG"
[ "$REASON" = timeout ] && RC=124
[ "$REASON" = fatal ] && RC=125
ELAPSED=$(( $(date +%s) - START ))

echo "----------------------------------------------------------------"
if [ "$MODE" = check ]; then
  if grep -q -E '\.NET runtime version' "$LOG"; then
    echo ".NET check passed: $(grep -m1 -o 'Found hostfxr in .*' "$LOG")"
  else
    echo ".NET check NOT passed (no '.NET runtime version' line in the log)."
    [ "$RC" -eq 0 ] && RC=1
  fi
  echo "Exit code: $RC   Time: ${ELAPSED}s   Log: $LOG"
  exit "$RC"
fi

# Find the target's output folder in Build Settings.json (falls back to Output/Web).
OUT_REL=$(python3 -I - "$PROJECT/Content/Settings/Build Settings.json" "$TARGET" <<'PY' 2>/dev/null
import json, sys
path, target = sys.argv[1], sys.argv[2]
preset, _, name = target.partition('.')
data = json.load(open(path, encoding='utf-8-sig')).get('Data', {})
for p in data.get('Presets') or []:
    if (p.get('Name') or '').lower() != preset.lower():
        continue
    for t in p.get('Targets') or []:
        if t.get('Platform') == 16 and (not name or (t.get('Name') or '').lower() == name.lower()):
            print((t.get('Output') or '').replace('\\', '/'))
            sys.exit(0)
PY
)
OUT="$PROJECT/${OUT_REL:-Output/Web}"
case "$OUT_REL" in /*) OUT="$OUT_REL" ;; esac
echo "Exit code: $RC   Time: ${ELAPSED}s   Log: $LOG"
if [ -d "$OUT" ]; then echo "Output ($OUT):"; ls -la "$OUT"; du -sh "$OUT"; else echo "No output folder at $OUT"; fi
exit "$RC"
