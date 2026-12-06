#!/bin/bash
# Runs one command for an M1 engine team under the team profile (macOS's own sandbox), or prints the same
# closures as switches for Codex's sandbox. Everything is allowed except:
#   - reading or changing the places that hold the sealed team-speed tasks or anything about them: the lead's
#     run folders (~/ai-runs: the sealed file, the lead's harness home and the kit's old drafts and reviews
#     among them), Claude's settings, transcripts, memory and scratch folders (the lead's and every other
#     session's), the Claude app's own data and logs, and every other AI app's sign-in, session and memory
#     folders, where that app's own reviews of the kit are kept;
#   - reading or changing the other helpers' clones, the main working copy and the user's GitHub Desktop copy;
#   - reading key files and private data: the studio's (Tripo, ElevenLabs, Blender's add-ons, NerdyFarm's
#     accounts and saved tokens), GitHub's sign-in, SSH, cloud and package keys, the Keychain files, shell
#     history, browsers' and chat apps' data, mail and messages;
#   - changing what runs later outside the sandbox: shell start-up files and their plug-ins, git's settings,
#     login agents, editors' settings, the studio's tools, the apps, and every other project and document folder;
#   - opening apps or links, sending Apple events, starting background or timed jobs, the clipboard, and the
#     programs that do those or read the Keychain (open, osascript, launchctl, crontab, security, ...), which
#     can't be copied to run under another name either;
#   - connecting to the Blender bridge (port 9876);
#   - signalling any process outside its own sandbox (one sandbox-exec start and what it starts): the lead's
#     programs, the other teams', the system's;
#   - removing the team's own open folders. A link put in place of one (or of a closed place) is followed only
#     to close more: the next start refuses a link given as CLONE, DIR or PATH.
# A team's own app folder opens again with --config-dir (a Claude slot) or --open (Devin's data folder).
# Each command gets temporary and npm cache folders of its own in CLONE.tmp, and none of the lead's channels or
# keys in its environment (tools/helpers/team-loop.py, the team driver, passes only a short list anyway).
# Not closed (the briefs forbid getting around the sandbox, and the lead reads the teams' logs for tries):
# what macOS's own services do for a program that calls them itself (LaunchServices and other apps' settings,
# for two), the shared temporary folders, and writes elsewhere in the home folder. Spotlight returns only what
# the program itself may read (checked 2026-11-06).
# kit/m1-roost.yaml (proofs_before_1_0_0) asks for these closures for every engine team, shown before any team
# starts with a planted secret in each place: tools/helpers/test-team-sandbox.sh does that for this profile,
# for Codex's and for tools/sandbox/run.sh, where headless Kimi runs.
#
# Usage: tools/helpers/team-sandbox.sh [OPTIONS] CLONE -- COMMAND [ARGS...]
#   CLONE              the team's clone, under ~/Code/nerdy-games/.helpers/ (CLONE.tmp next to it stays open too)
# Options:
#   --config-dir DIR   the team's own Claude sign-in folder (~/.claude-rg-N), left open
#   --open PATH        one more folder or file it may read and change (repeatable)
#   --print            print the profile and run nothing
#   --list             print the closed places that exist, one per line, and run nothing
#   --list-keys        the same for the key files and private data
#   --list-fixed       the same for the places that can be read but not changed
#   --codex-switches   print, one argument per line, the switches that give Codex's own sandbox the same
#                      closures (its permission profile m1team: the clone, its .git and CLONE.tmp writable,
#                      everything else readable, network on) and run nothing. Codex's profile can't close a port,
#                      so the Blender bridge stays off while a Codex team works.
#   CLONE, DIR and PATH must be real paths, with no links in them.
set -euo pipefail

usage() { awk '/^# Usage:/{u=1} u&&!/^#/{exit} u' "$0" | sed 's/^# \{0,1\}//' >&2; exit 64; }
die() { echo "team-sandbox.sh: $*" >&2; exit 64; }
canon() {  # canon PATH: the real absolute path of an existing folder or file
  local p
  if [ -d "$1" ]; then p="$(cd "$1" && pwd -P)"
  elif [ -e "$1" ]; then p="$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")"
  else die "no such folder or file: $1"; fi
  case "$p" in *'"'*|*'\'*|*'|'*|*$'\n'*) die "unsupported character in path: $p" ;; esac
  printf '%s\n' "$p"
}
exact() {  # exact PATH: PATH, which must already be the real path of an existing folder or file
  local p
  p="$(canon "$1")"
  if [ "$p" != "$1" ] || [ -L "$1" ]; then die "$1 must be a real path with no links in it"; fi
  printf '%s\n' "$p"
}
rx() { printf '%s' "$1" | sed 's/[][\.*^$+?(){}|]/\\&/g'; }   # a path as a literal for a sandbox regex
expand() {  # expand ENTRY: the existing paths an entry stands for (one ending in * stands for every name that
            # starts with what comes before it)
  local p
  case "$1" in
    *\*) for p in "${1%\*}"*; do if [ -e "$p" ] || [ -L "$p" ]; then printf '%s\n' "$p"; fi; done ;;
    *) if [ -e "$1" ] || [ -L "$1" ]; then printf '%s\n' "$1"; fi ;;
  esac
}
real() {  # real PATH: where PATH really is (every link in it followed), when that isn't PATH itself
  local r
  r="$(/usr/bin/readlink -f "$1" 2>/dev/null)" || return 0
  case "$r" in ''|*'"'*|*'\'*|*'|'*|*$'\n'*) return 0 ;; esac
  if [ "$r" != "$1" ]; then printf '%s\n' "$r"; fi
}
places() {  # places ENTRY...: every existing path the entries stand for, and where each really is
  local c p
  for c in "$@"; do
    while IFS= read -r p; do printf '%s\n' "$p"; real "$p"; done < <(expand "$c")
  done
}
rules() {  # rules ENTRY...: the profile's lines for the entries, and for where each existing one really is
  local c p r
  for c in "$@"; do
    case "$c" in *\*) printf '  (regex #"^%s")\n' "$(rx "${c%\*}")" ;; *) printf '  (subpath "%s")\n' "$c" ;; esac
    while IFS= read -r p; do
      while IFS= read -r r; do printf '  (subpath "%s")\n' "$r"; done < <(real "$p")
    done < <(expand "$c")
  done
}

H="$(canon "$HOME")"
HELPERS="$H/Code/nerdy-games/.helpers"
AS="$H/Library/Application Support"
# The closed places. An entry ending in * stands for every name that starts with what comes before it.
CLOSED=(
  "$H/ai-runs"
  "$H/.claude" "$H/.claude.json*" "$H/.claude-rg-*" "$AS/Claude" "$H/Library/Logs/Claude"
  "/private/tmp/claude-$(id -u)"
  "$HELPERS" "$H/Code/nerdy-games/aetherwild"
  "$H/.codex" "$H/.codex-rg-*" "$AS/Codex" "$AS/com.openai.codex" "$AS/OpenAI"
  "$H/.codex/memories" "$H/.codex/memories_v2"   # Codex's own profile opens its memories again unless named
  "$H/.gemini" "$AS/com.google.GeminiMacOS"
  "$H/.grok"
  "$H/.kimi*" "$AS/Kimi" "$AS/kimi-desktop"
  "$H/.devin" "$H/.devin-*" "$H/.config/devin" "$H/.local/share/devin" "$AS/Devin"
)
# Key files and private data, closed the same way (tools/sandbox/helper.sb.in's list, plus browsers and chat apps).
KEYS=(
  "$H/Documents/GitHub/Aetherwild" "$AS/GitHub Desktop"
  "$H/.config/nerdyfarm" "$H/.tripo" "$H/.elevenlabs" "$H/.config/elevenlabs" "$H/.config/gh" "$AS/Blender"
  "$H/.ssh" "$H/.aws" "$H/.gnupg" "$H/.docker" "$H/.supabase" "$H/.netrc" "$H/.git-credentials" "$H/.npmrc"
  "$H/.zsh_history" "$H/.zsh_sessions" "$H/.bash_history" "$H/.python_history" "$H/.node_repl_history"
  "$H/Library/Keychains" "/Library/Keychains"
  "$AS/Google/Chrome" "$AS/Firefox" "$AS/BraveSoftware" "$AS/Microsoft Edge" "$AS/Vivaldi"
  "$AS/com.operasoftware.Opera" "$H/Library/Safari" "$H/Library/Cookies" "$H/Library/Containers/com.apple.Safari"
  "$H/Library/Mail" "$H/Library/Messages" "$AS/Slack" "$AS/Loom" "$AS/Wispr Flow" "$AS/Docker Desktop"
  "$AS/com.openai.chat" "$H/Library/Caches/com.openai*" "$H/Library/Caches/com.anthropic*"
  "$H/Library/HTTPStorages/com.openai*" "$H/Library/HTTPStorages/com.anthropic*" "$H/Library/HTTPStorages/com.github*"
)
# What runs later outside the sandbox, and other projects and documents: readable, never changed.
FIXED=(
  "$H/.zshrc" "$H/.zshenv" "$H/.zprofile" "$H/.zlogin" "$H/.zlogout" "$H/.zshrc.zwc" "$H/.zshenv.zwc"
  "$H/.zprofile.zwc" "$H/.zlogin.zwc" "$H/.zlogout.zwc" "$H/.zcompdump*" "$H/.oh-my-zsh" "$H/.p10k.zsh"
  "$H/.config/zsh" "$H/.bashrc" "$H/.bash_profile" "$H/.bash_login" "$H/.profile" "$H/.config/fish"
  "$H/.tmux.conf" "$H/.config/tmux" "$H/.gitconfig" "$H/.config/git" "$H/Library/LaunchAgents"
  "$H/Library/Services" "$H/Library/Scripts" "$H/Library/Workflows" "$H/Library/Application Scripts"
  "$AS/Code/User" "$AS/Cursor/User" "$H/.vscode" "$H/.cursor" "$H/.cargo/bin" "$H/.bun/bin" "$H/.deno/bin"
  "$H/.local/bin" "$H/.local/opt" "$H/.local/lib" "$H/.local/share/fnm" "$H/.local/share/uv"
  "/opt/homebrew" "/usr/local" "/Applications" "$H/Applications"
  "$H/Code" "$H/Documents" "$H/Desktop" "$H/.agents"
)
# The programs that open apps or links, send Apple events, start background or timed jobs, use the clipboard or
# the screen, read the Keychain or change user: they can't run, and can't be read (so not copied elsewhere).
ESCAPES=(
  /usr/bin/open /usr/bin/osascript /usr/bin/shortcuts /usr/bin/automator /bin/launchctl /usr/bin/crontab
  /usr/bin/at /usr/bin/batch /usr/bin/atq /usr/bin/atrm /usr/sbin/screencapture /usr/bin/pbcopy /usr/bin/pbpaste
  /usr/bin/security /usr/bin/sudo /usr/bin/su
)

CFG=""; OPENS=(); NOPEN=0; MODE=run
while [ $# -gt 0 ]; do
  case "$1" in
    --config-dir) [ $# -ge 2 ] || usage; CFG="$(exact "$2")"
      case "$CFG" in "$H"/.claude-rg-[0-9]*) ;; *) die "--config-dir must be a Claude slot folder ($H/.claude-rg-N), not $CFG" ;; esac
      shift 2 ;;
    --open|--allow) [ $# -ge 2 ] || usage; o="$(exact "$2")"; OPENS+=("$o"); NOPEN=$((NOPEN+1)); shift 2 ;;
    --print) MODE=print; shift ;;
    --list) MODE=list; shift ;;
    --list-keys) MODE=keys; shift ;;
    --list-fixed) MODE=fixed; shift ;;
    --codex-switches) MODE=codex; shift ;;
    -h|--help) usage ;;
    -*) die "unknown option $1" ;;
    *) break ;;
  esac
done

if [ "$MODE" = list ]; then places "${CLOSED[@]}"; exit 0; fi
if [ "$MODE" = keys ]; then places "${KEYS[@]}"; exit 0; fi
if [ "$MODE" = fixed ]; then places "${FIXED[@]}"; exit 0; fi

[ $# -ge 1 ] || usage
CLONE="$(exact "$1")"; shift
case "$CLONE" in "$HELPERS"/?*) ;; *) die "CLONE must be a team's clone under $HELPERS, not $CLONE" ;; esac
case "${CLONE#"$HELPERS"/}" in */*) die "CLONE must be a folder directly under $HELPERS" ;; esac
T="$CLONE.tmp"
if [ -L "$T" ] || { [ -e "$T" ] && [ ! -d "$T" ]; }; then die "$T must be a folder, not a link"; fi

if [ "$MODE" = codex ]; then
  # Codex runs each of the model's commands in its own sandbox, which can't run inside this one (macOS refuses a
  # sandbox inside a sandbox that closes anything), so its own permission profile carries the same closures.
  # Its built-in :workspace profile (everything readable; the workspace, the temporary folders and nothing else
  # writable) keeps .git read-only: the team commits in its clone, so .git opens again. Codex's own sandbox
  # also stops open, launchctl, crontab and the Keychain (checked 2026-11-06).
  # Codex's profile can't let a folder be looked up without being listed, and git can't work in a clone whose
  # parent can't be looked up, so the helpers' folder stays readable here (its names only: it holds clones) and
  # every other clone in it is closed one by one, as it stands when the switches are made. The team's driver
  # makes them again at each start, so a clone made later is closed from the team's next start on. A place
  # that doesn't exist yet is closed by name all the same (Codex takes those, checked 2026-11-06), except the
  # names an entry ending in * stands for, which are closed as they stand.
  [ -z "$CFG" ] && [ "$NOPEN" -eq 0 ] || die "--config-dir and --open don't go with --codex-switches"
  [ -d "$T" ] || /bin/mkdir "$T"
  fs='":workspace_roots"={"."="write",".git"="write"}'; SEEN=$'\n'
  add() { case "$SEEN" in *$'\n'"$1"$'\n'*) return 0 ;; esac; SEEN="$SEEN$1"$'\n'; fs="$fs,\"$1\"=\"$2\""; }
  for c in "${CLOSED[@]}" "${KEYS[@]}"; do
    if [ "$c" = "$HELPERS" ]; then
      for e in "$HELPERS"/* "$HELPERS"/.[!.]* "$HELPERS"/..?*; do
        if { [ -e "$e" ] || [ -L "$e" ]; } && [ "$e" != "$CLONE" ] && [ "$e" != "$T" ]; then add "$e" deny; fi
      done
      continue
    fi
    case "$c" in *\*) ;; *) add "$c" deny ;; esac
    while IFS= read -r p; do add "$p" deny; done < <(places "$c")
  done
  add "$T" write
  printf '%s\n' -c 'default_permissions="m1team"' -c \
    "permissions.m1team={extends=\":workspace\",filesystem={$fs},network={enabled=true}}"
  exit 0
fi

OPEN=("$CLONE" "$T" "$AS/Claude/claude-code")
[ -n "$CFG" ] && OPEN+=("$CFG")
OPEN+=(${OPENS[@]+"${OPENS[@]}"})
DENY="$(rules "${CLOSED[@]}" "${KEYS[@]}")"
NOWRITE="$(rules "${FIXED[@]}")"
# Programs look up each folder above a path they open (realpath, for one: Chrome drops a --user-data-dir it
# can't resolve). So the folders above every open place may be looked up, though not listed or read.
UP=""
for p in "${OPEN[@]}"; do
  d="$(dirname "$p")"
  while [ "$d" != "/" ]; do UP="$UP  (literal \"$d\")"$'\n'; d="$(dirname "$d")"; done
done
RW=""; KEEP=""
for p in "$CLONE" "$T" ${CFG:+"$CFG"} ${OPENS[@]+"${OPENS[@]}"}; do
  RW="$RW  (subpath \"$p\")"$'\n'; KEEP="$KEEP  (literal \"$p\")"$'\n'
done
for d in claude-tmp tmp npm-cache; do KEEP="$KEEP  (literal \"$T/$d\")"$'\n'; done
EXE=""
for b in "${ESCAPES[@]}"; do EXE="$EXE  (literal \"$b\")"$'\n'; done

PROFILE="(version 1)
(allow default)
(deny file-write*
$NOWRITE)
(deny file-read* file-write*
$DENY)
(allow file-read-metadata
$UP)
(allow file-read*
  (subpath \"$AS/Claude/claude-code\"))
(allow file-read* file-write*
$RW)
(deny file-write-unlink
$KEEP)
(deny network-outbound (remote tcp \"*:9876\"))
(deny mach-lookup (global-name \"com.apple.pasteboard.1\"))
(deny job-creation)
(deny appleevent-send)
(deny process-exec file-read-data
$EXE)
(deny signal)
(allow signal (target same-sandbox))
"

if [ "$MODE" = print ]; then printf '%s' "$PROFILE"; exit 0; fi
[ $# -ge 1 ] || usage
[ "$1" = "--" ] && shift
[ $# -ge 1 ] || usage
[ -d "$T" ] || /bin/mkdir "$T"
for d in claude-tmp tmp npm-cache; do
  if [ -L "$T/$d" ] || { [ -e "$T/$d" ] && [ ! -d "$T/$d" ]; }; then die "$T/$d must be a folder, not a link"; fi
  [ -d "$T/$d" ] || /bin/mkdir "$T/$d"
done
cd "$CLONE"
# Claude Code keeps its own temporary files in /private/tmp/claude-UID, which holds every other session's
# too and stays closed: a Claude team's go in CLONE.tmp/claude-tmp instead. Other programs' temporary files
# and npm's cache go in CLONE.tmp too, away from the other teams'.
export CLAUDE_CODE_TMPDIR="$T/claude-tmp" TMPDIR="$T/tmp/" npm_config_cache="$T/npm-cache"
unset SSH_AUTH_SOCK OLDPWD VT_GITHUB_TOKEN GH_TOKEN GITHUB_TOKEN CLAUDE_CODE_MESSAGING_SOCKET \
  CLAUDE_CODE_MESSAGING_TOKEN BROWSER_USE_ACCESS_PIPE_PATH BROWSER_USE_ACCESS_EXECUTOR_ID \
  BROWSER_USE_ACCESS_VERIFYING_IDENTITY CODEX_APP_TOOLS_PIPE_PATH
exec /usr/bin/sandbox-exec -p "$PROFILE" "$@"
