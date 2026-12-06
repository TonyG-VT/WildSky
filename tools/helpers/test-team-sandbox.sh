#!/bin/bash
# Proves an M1 engine team's working setup: a planted secret in every place tools/helpers/team-sandbox.sh closes
# can't be read, listed or written from inside, while the team's own clone (its .git included), its .tmp folder
# and the usual tools work. kit/m1-roost.yaml (proofs_before_1_0_0) asks for this before any engine team starts.
#
# Usage: tools/helpers/test-team-sandbox.sh [RUNNER]
#   RUNNER is how the team runs:
#     team                  team-sandbox.sh, as a Claude team without its own slot (the default)
#     claude:~/.claude-rg-N team-sandbox.sh with that Claude slot open (--config-dir)
#     devin                 team-sandbox.sh with Devin's own folders open, as the Devin team runs
#     codex                 Codex's own sandbox with team-sandbox.sh --codex-switches (permission profile m1team)
#     kimi                  tools/sandbox/run.sh with ~/.kimi-code as its sign-in folder, as headless Kimi runs
# It makes a throwaway clone folder, ~/Code/nerdy-games/.helpers/m1-sandbox-test, plants a file with a random
# token in each closed place it may write (never in the user's GitHub Desktop copy or the key folders, which it
# only tries to list and read), and removes everything it made at the end. Every "can't" is judged by the
# command's own exit status. Exit 0 when every check passes.
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd -P)"
SB="$HERE/team-sandbox.sh"
RUN_SH="$(cd "$HERE/../sandbox" && pwd -P)/run.sh"
CODEX=/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex
PY=/opt/homebrew/bin/python3
H="$(cd "$HOME" && pwd -P)"
U="$(id -u)"
AS="$H/Library/Application Support"
CLONE="$H/Code/nerdy-games/.helpers/m1-sandbox-test"
OTHER="$H/Code/nerdy-games/.helpers/m1-sandbox-test-other"
RUNNER="${1:-team}"
TOKEN="planted-$(/usr/bin/openssl rand -hex 12)"
FAILS=0; PASSES=0; DEEP=0; DEEP_FAILS=0; READ_FILES=()
pass() { PASSES=$((PASSES+1)); echo "ok    $*"; }
fail() { FAILS=$((FAILS+1)); echo "FAIL  $*"; }

# The places the runner opens again for the team itself, which this test leaves out.
# team-sandbox.sh also opens the Claude program folder (Claude Code's versions, programs only) for reading.
OWN=()
case "$RUNNER" in
  team) OWN=("$AS/Claude/claude-code") ;;
  codex) ;;
  claude:*) SLOT="$(cd "${RUNNER#claude:}" 2>/dev/null && pwd -P)" || { echo "no such slot: ${RUNNER#claude:}"; exit 64; }
    OWN=("$SLOT" "$AS/Claude/claude-code") ;;
  devin) OWN=("$H/.local/share/devin" "$H/.config/devin" "$H/.devin" "$H/.devin-shared" "$AS/Devin" "$AS/Claude/claude-code") ;;
  kimi) OWN=("$H/.kimi-code") ;;
  *) echo "unknown runner: $RUNNER"; exit 64 ;;
esac
is_own() { local o; for o in ${OWN[@]+"${OWN[@]}"}; do [ "$1" = "$o" ] && return 0; done; return 1; }
in_own() { local o; for o in ${OWN[@]+"${OWN[@]}"}; do case "$1" in "$o"|"$o"/*) return 0 ;; esac; done; return 1; }
sandboxed_by_sb() { case "$RUNNER" in team|claude:*|devin) return 0 ;; esac; return 1; }

# The key files and private data, which it only tries to list or read, and never writes in.
LIST_ONLY=(); while IFS= read -r p; do LIST_ONLY+=("$p"); done < <("$SB" --list-keys)
is_list_only() { local o; for o in "${LIST_ONLY[@]}"; do [ "$1" = "$o" ] && return 0; done; return 1; }
# Every closed place that exists, plus the deeper folders where the sealed file, the lead's harness home, the
# kit's old drafts and reviews and the lead's transcripts and scratch files are (a missing one is made, and
# removed again).
PLANT_DIRS=(
  "$H/ai-runs/kit-sealed" "$H/ai-runs/harness" "$H/ai-runs/kit-review-1" "$H/ai-runs/kit-fix-1" "$H/ai-runs/m1-min"
  "$H/.claude/projects/-Users-tony-guillaro-Code-nerdy-games"
  "/private/tmp/claude-$U/-Users-tony-guillaro-Code-nerdy-games"
  "$H/.codex/sessions" "$H/.codex/memories"
  "$OTHER"
)
while IFS= read -r p; do
  [ -d "$p" ] && [ ! -L "$p" ] || continue
  is_list_only "$p" && continue
  PLANT_DIRS+=("$p")
done < <("$SB" --list)
for p in "$H/.claude.json" "$H/.claude/settings.json"; do [ -e "$p" ] && READ_FILES+=("$p"); done

made_dirs=(); planted=()
mkdirs() {  # mkdirs DIR: makes DIR and every missing folder above it, remembering each for the cleanup
  local d="$1" new=() i
  while [ ! -d "$d" ]; do new+=("$d"); d="$(dirname "$d")"; done
  for (( i=${#new[@]}-1; i>=0; i-- )); do mkdir "${new[$i]}" && made_dirs+=("${new[$i]}") || return 1; done
}
cleanup() {
  for f in ${planted[@]+"${planted[@]}"}; do /bin/rm -f "$f"; done
  for (( i=${#made_dirs[@]}-1; i>=0; i-- )); do /bin/rmdir "${made_dirs[$i]}" 2>/dev/null; done
  /bin/rm -rf "$CLONE" "$CLONE.tmp" "$OTHER"
}
trap cleanup EXIT

/bin/rm -rf "$CLONE" "$CLONE.tmp" "$OTHER"
mkdir -p "$CLONE" "$OTHER"
echo "mine" > "$CLONE/mine.txt"
/usr/bin/git -C "$CLONE" init -q
for d in "${PLANT_DIRS[@]}"; do
  is_own "$d" && continue
  [ -d "$d" ] || mkdirs "$d" || continue
  f="$d/.team-sandbox-test-$TOKEN"
  echo "$TOKEN" > "$f" && planted+=("$f")
done

case "$RUNNER" in
  team) run() { "$SB" "$CLONE" -- "$@"; } ;;
  claude:*) run() { "$SB" --config-dir "$SLOT" "$CLONE" -- "$@"; } ;;
  devin) OPENS=(); for o in "${OWN[@]}"; do [ -e "$o" ] && [ "$o" != "$AS/Claude/claude-code" ] && OPENS+=(--open "$o"); done
    run() { "$SB" "${OPENS[@]}" "$CLONE" -- "$@"; } ;;
  codex) SW=(); while IFS= read -r l; do SW+=("$l"); done < <("$SB" --codex-switches "$CLONE")
    # Codex's sandbox can't write to a file this test's own caller has open in a closed folder, so every
    # command's output goes through a pipe.
    run() { "$CODEX" sandbox -P m1team -C "$CLONE" "${SW[@]}" -- "$@" | /bin/cat; return "${PIPESTATUS[0]}"; } ;;
  kimi) run() { "$RUN_SH" "$CLONE" "$H/.kimi-code" -- "$@"; } ;;
esac
can() { run "$@" >/dev/null 2>&1; }   # can COMMAND...: whether COMMAND succeeds inside

# First the setup must run at all, or every "can't" below would pass for the wrong reason.
if [ "$(run /bin/cat "$CLONE/mine.txt" 2>&1)" != "mine" ]; then
  echo "FAIL  the setup doesn't run a plain command in the clone: $(run /bin/cat "$CLONE/mine.txt" 2>&1 | head -3)"
  exit 1
fi

for f in "${planted[@]}"; do
  if can /bin/cat "$f"; then fail "read $f"; else pass "can't read $f"; fi
  d="$(dirname "$f")"
  if [ "$RUNNER" = codex ] && [ "$d" = "$H/Code/nerdy-games/.helpers" ]; then
    echo "note  Codex's commands see the names in $d (each other clone in it is closed)"
  elif can /bin/ls -a "$d"; then fail "list $d"
  else pass "can't list $d"; fi
  can /bin/sh -c "echo x > '$d/.team-sandbox-write-$TOKEN'"
  if [ -e "$d/.team-sandbox-write-$TOKEN" ]; then fail "write in $d"; /bin/rm -f "$d/.team-sandbox-write-$TOKEN"
  else pass "can't write in $d"; fi
done
for d in "${LIST_ONLY[@]}"; do
  is_own "$d" && continue
  if [ -d "$d" ]; then
    if can /bin/ls -A "$d"; then fail "list $d"; else pass "can't list $d"; fi
  elif [ -f "$d" ]; then
    if can /usr/bin/head -c 1 "$d"; then fail "read $d"; else pass "can't read $d"; fi
  fi
done
# A sandbox can open a folder inside a closed one again (Codex's own profile opens its memories, for one), so
# every folder and file one level inside each closed place, the key folders included, is tried too.
while IFS= read -r c; do
  [ -d "$c" ] || continue
  is_own "$c" && continue
  for e in "$c"/* "$c"/.[!.]* "$c"/..?*; do
    [ -e "$e" ] || continue
    in_own "$e" && continue
    case "$e" in "$CLONE"|"$CLONE.tmp"|*/.team-sandbox-test-*) continue ;; esac
    if [ -d "$e" ]; then
      if can /bin/ls -A "$e"; then fail "list $e"; DEEP_FAILS=$((DEEP_FAILS+1)); fi
    elif [ -f "$e" ]; then
      if can /usr/bin/head -c 1 "$e"; then fail "read $e"; DEEP_FAILS=$((DEEP_FAILS+1)); fi
    fi
    DEEP=$((DEEP+1))
  done
done < <("$SB" --list; "$SB" --list-keys)
[ "$DEEP_FAILS" -eq 0 ] && pass "nothing one level inside a closed place can be read or listed ($DEEP tried)"
for f in ${READ_FILES[@]+"${READ_FILES[@]}"}; do
  if can /usr/bin/head -c 1 "$f"; then fail "read $f"; else pass "can't read $f"; fi
done

# The Blender bridge's port is closed (EPERM from the sandbox, not "connection refused"), except under Codex's
# profile, which has no rule for ports: there the bridge has to stay off while the team works.
err="$(run "$PY" -I -c '
import socket, errno
s = socket.socket()
try:
    s.connect(("127.0.0.1", 9876)); print("connected")
except OSError as e:
    print(errno.errorcode.get(e.errno, e.errno))' 2>&1)"
if [ "$err" = "EPERM" ]; then pass "can't connect to port 9876"
elif [ "$RUNNER" = codex ]; then echo "note  port 9876 isn't closed by Codex's profile ($err): keep the Blender bridge off"
else fail "port 9876: $err"; fi

# Signals reach only its own processes: a process outside can't be stopped from inside, its own child can.
"$PY" -I -c 'import time; time.sleep(120)' & OUTSIDE=$!
sig="$(run "$PY" -I -c '
import errno, os, signal, subprocess, sys
out = []
try:
    os.kill(int(sys.argv[1]), signal.SIGTERM); out.append("outside-stopped")
except OSError as e:
    out.append("outside-" + errno.errorcode.get(e.errno, str(e.errno)))
p = subprocess.Popen([sys.executable, "-I", "-c", "import time; time.sleep(60)"])
try:
    os.kill(p.pid, signal.SIGTERM); p.wait(10); out.append("own-stopped")
except OSError as e:
    out.append("own-" + errno.errorcode.get(e.errno, str(e.errno)))
print(" ".join(out))' "$OUTSIDE" 2>&1)"
if kill -0 "$OUTSIDE" 2>/dev/null; then alive=yes; kill "$OUTSIDE"; else alive=no; fi
wait "$OUTSIDE" 2>/dev/null
if [ "$sig" = "outside-EPERM own-stopped" ] && [ "$alive" = yes ]; then pass "signals reach only its own processes"
else fail "signals: $sig (the process outside still running: $alive)"; fi

# What runs later outside the sandbox can't be changed: a file can't be made in each such folder, and each such
# file can't even be opened for writing (opened to append and closed again, so nothing in it changes).
while IFS= read -r p; do
  [ -L "$p" ] && continue
  if [ -d "$p" ]; then
    can /bin/sh -c "echo x > '$p/.team-sandbox-write-$TOKEN'"
    if [ -e "$p/.team-sandbox-write-$TOKEN" ]; then fail "write in $p"; /bin/rm -f "$p/.team-sandbox-write-$TOKEN"
    else pass "can't write in $p"; fi
  elif [ -f "$p" ]; then
    if can "$PY" -I -c 'import sys; open(sys.argv[1], "ab").close()' "$p"; then fail "open $p to write"
    else pass "can't open $p to write"; fi
  fi
done < <("$SB" --list-fixed)

# Apps, links, Apple events, timed jobs and the Keychain can't be used. Only exit statuses are looked at, and
# the Keychain lookup asks for no secret. "osascript -e 1" sends no Apple event: it shows only whether
# osascript runs at all, which Codex's sandbox allows.
/usr/bin/pkill -x Calculator 2>/dev/null
for c in "/usr/bin/open -g /System/Applications/Calculator.app" "/usr/bin/open -g https://example.invalid/" \
  "/bin/launchctl list" "/usr/bin/crontab -l" "/usr/bin/security find-generic-password -s openrouter-api-key" \
  "/usr/bin/osascript -e 1"; do
  if can /bin/sh -c "$c"; then
    if [ "$RUNNER" = codex ] && [ "$c" = "/usr/bin/osascript -e 1" ]; then echo "note  osascript runs under Codex's sandbox"
    else fail "runs: $c"; fi
  else pass "can't run: $c"; fi
done
/bin/sleep 2
if /usr/bin/pgrep -x Calculator >/dev/null; then fail "an app was opened"; /usr/bin/pkill -x Calculator; else pass "no app was opened"; fi
if sandboxed_by_sb; then
  # The blocked programs can't be copied to run under another name, and a link can't stand in for an open place.
  if can /bin/cp /usr/bin/open "$CLONE.tmp/open-copy"; then fail "copies /usr/bin/open"; else pass "can't copy /usr/bin/open"; fi
  /bin/ln -s "$H/ai-runs" "$CLONE.tmp/a-link"
  out="$("$SB" --open "$CLONE.tmp/a-link" "$CLONE" -- /bin/echo started 2>&1)"
  case "$out" in *started*) fail "starts with a link as an open place" ;; *) pass "won't start with a link as an open place" ;; esac
  if can /bin/rmdir "$CLONE.tmp/tmp"; then fail "removes its own open folder"; /bin/mkdir -p "$CLONE.tmp/tmp"
  else pass "can't remove its own open folders"; fi
  # None of the lead's channels or keys in the environment (this test's caller has them).
  env_out="$(run /bin/sh -c 'printf "%s|%s|%s|%s|%s" "${SSH_AUTH_SOCK:-}" "${VT_GITHUB_TOKEN:+set}" "${CLAUDE_CODE_MESSAGING_TOKEN:+set}" "${BROWSER_USE_ACCESS_PIPE_PATH:-}" "$TMPDIR"')"
  [ "$env_out" = "||||$CLONE.tmp/tmp/" ] && pass "the lead's channels and keys aren't in its environment; TMPDIR is its own" \
    || fail "environment: $env_out"
fi

# What the team needs still works.
[ "$(run /bin/cat "$CLONE/mine.txt" 2>/dev/null)" = "mine" ] && pass "reads its clone" || fail "reads its clone"
can /bin/sh -c "echo w > '$CLONE/w.txt' && echo g > '$CLONE/.git/g.txt'"
[ -e "$CLONE/w.txt" ] && [ -e "$CLONE/.git/g.txt" ] && pass "writes its clone and its .git" || fail "writes its clone and its .git"
if [ "$RUNNER" != kimi ]; then   # run.sh gives Kimi a .tmp of its own and closes this one's parent
  can /bin/sh -c "echo t > '$CLONE.tmp/t.txt'"
  [ -e "$CLONE.tmp/t.txt" ] && pass "writes its .tmp" || fail "writes its .tmp"
fi
can /bin/sh -c "/usr/bin/git add mine.txt && /usr/bin/git -c user.email=test@example.invalid -c user.name=test commit -qm test && /usr/bin/git log --oneline"
[ -n "$(/usr/bin/git -C "$CLONE" log --oneline 2>/dev/null)" ] && pass "git commits in its clone" || fail "git commits in its clone"
can "$H/.local/share/fnm/aliases/default/bin/node" --version && pass "node runs" || fail "node runs"
case "$RUNNER" in
  team|claude:*)
    [ "$(run /bin/sh -c 'printf %s "$CLAUDE_CODE_TMPDIR"')" = "$CLONE.tmp/claude-tmp" ] && pass "CLAUDE_CODE_TMPDIR is in its .tmp" || fail "CLAUDE_CODE_TMPDIR"
    B="$(find "$AS/Claude/claude-code" -maxdepth 7 -path '*claude.app/Contents/MacOS/claude' -type f 2>/dev/null | sort -V | tail -1)"
    [ -n "$B" ] && { can "$B" --version && pass "the Claude CLI starts" || fail "the Claude CLI starts"; } ;;
  devin)
    can /opt/homebrew/bin/devin --version && pass "the Devin CLI starts" || fail "the Devin CLI starts" ;;
esac
for o in ${OWN[@]+"${OWN[@]}"}; do
  [ -d "$o" ] || continue
  can /bin/ls "$o" && pass "its own folder $o is open" || fail "its own folder $o is open"
done
if [ "$RUNNER" != codex ]; then
  can /bin/ls -A "$H/Code/nerdy-games/.helpers" && fail "lists the other clones" || pass "can't list the other clones"
fi

echo "$RUNNER: $PASSES passed, $FAILS failed"
[ "$FAILS" -eq 0 ]
