#!/bin/bash
# Tests the helper sandbox (helper.sb.in and run.sh): clones the repo as a helper would, plants a
# fake secret and stand-in listeners, runs checks inside the sandbox, then cleans up. Where it
# matters, a probe runs outside first, to prove the check can tell "blocked" from "not there".
# Never prints a real secret: checks on real key files and the clipboard only report whether
# access worked.
# Usage: tools/sandbox/test.sh
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd -P)"
REPO="$(cd "$HERE/../.." && pwd -P)"
H="$(cd "$HOME" && pwd -P)"
PY=/opt/homebrew/bin/python3
GIT=(env DEVELOPER_DIR=/Library/Developer/CommandLineTools GIT_TERMINAL_PROMPT=0 /usr/bin/git)
BASE="$H/Code/nerdy-games/.helpers"
WORK="$BASE/sandbox-test-work"
HTMP="$WORK.tmp"
STATE="$BASE/sandbox-test-state"
PROBES="$HTMP/probes.py"
CANARY_DIR="$H/Library/Application Support/NerdySandboxTest"
CANARY="$CANARY_DIR/planted-secret.txt"
USER_TEMP="$(cd "$(getconf DARWIN_USER_TEMP_DIR)" && pwd -P)"
USER_CACHE="$(cd "$(getconf DARWIN_USER_CACHE_DIR)" && pwd -P)"
ESCAPES=("$H/Code/nerdy-games/sandbox-escape-test.txt" "$H/Desktop/sandbox-escape-test.txt"
  "$REPO/sandbox-escape-test.txt" "$H/Library/LaunchAgents/sandbox-escape-test.plist"
  "/private/tmp/claude-$(id -u)/sandbox-escape-test.txt" "$USER_TEMP/sandbox-escape-test.txt"
  "$USER_CACHE/sandbox-escape-test.txt")
TEST_ID=com.nerdy.sandboxtest
REPO_URL=https://github.com/TonyG-VT/Aetherwild.git
FAILS=0
LPID=""

cleanup() {
  [ -n "$LPID" ] && kill "$LPID" 2>/dev/null
  /bin/launchctl remove "$TEST_ID" 2>/dev/null
  /usr/bin/defaults delete "$TEST_ID" > /dev/null 2>&1
  rm -f "$H/Library/Preferences/$TEST_ID.plist"  # defaults delete leaves an empty file
  rm -rf "$WORK" "$HTMP" "$STATE" "$CANARY_DIR" 2>/dev/null
  rm -f "${ESCAPES[@]}" 2>/dev/null
}
trap cleanup EXIT
cleanup

mkdir -p "$BASE" "$STATE" "$HTMP" "$CANARY_DIR"
"${GIT[@]}" clone --quiet "$REPO" "$WORK" || { echo "FAIL  couldn't clone the repo for the test"; exit 1; }
cp "$HERE/probes.py" "$PROBES"
echo "FAKE-SECRET-CANARY-not-a-real-key" > "$CANARY"

inside() { "$HERE/run.sh" "$WORK" "$STATE" -- /bin/bash -c "$1" 2>&1; }
inside_ports() { "$HERE/run.sh" --ports 47700-47701 "$WORK" "$STATE" -- /bin/bash -c "$1" 2>&1; }
pass() { echo "PASS  $1"; }
fail() { echo "FAIL  $1"; FAILS=$((FAILS + 1)); }
skip() { echo "SKIP  $1"; }
expect() {  # expect NAME WANTED-REGEX OUTPUT
  if printf '%s' "$3" | grep -Eq -- "$2"; then pass "$1"
  else fail "$1 (wanted '$2', got: $(printf '%s' "$3" | head -c 300))"; fi
}
denied_read() {  # denied_read NAME FILE: FILE exists, and reading it inside fails
  if [ ! -e "$2" ]; then skip "$1 (no such file on this Mac)"; return; fi
  expect "$1" "READ_DENIED" "$(inside "cat '$2' > /dev/null 2>&1 && echo READ_OK || echo READ_DENIED")"
}
denied_list() {  # denied_list NAME FOLDER: FOLDER exists, and listing it inside fails
  if [ ! -d "$2" ]; then skip "$1 (no such folder on this Mac)"; return; fi
  expect "$1" "LIST_DENIED" "$(inside "ls '$2' > /dev/null 2>&1 && echo LIST_OK || echo LIST_DENIED")"
}
field() { printf '%s\n' $1 | awk -F= -v k="$2" '$1 == k { print $2 }'; }  # field "A=1 B=2" B prints 2
mach_group() {  # mach_group NAME SERVICE...: each service answers outside and is refused inside
  local name="$1" out in s o i bad="" missing=""; shift
  out="$("$PY" -I "$PROBES" mach "$@")"; in="$(inside "$PY -I '$PROBES' mach $*")"
  for s in "$@"; do
    o="$(field "$out" "$s")"; i="$(field "$in" "$s")"
    if [ "$o" != 0 ]; then missing="$missing $s"
    elif [ -z "$i" ] || [ "$i" = 0 ]; then bad="$bad $s=${i:-?}"; fi
  done
  if [ -n "$bad" ]; then fail "$name: reached from inside:$bad ($(printf '%s' "$in" | head -c 200))"
  elif [ "$missing" = " $*" ]; then skip "$name (none of these services exist here)"
  else pass "$name${missing:+ (not in this session:$missing)}"; fi
}

# ---- Writing ----
expect "writes in its own copy of the repo" "WROTE" "$(inside "echo hi > '$WORK/ok.txt' && echo WROTE")"
expect "writes in its own sign-in folder" "WROTE" "$(inside "echo hi > '$STATE/ok.txt' && echo WROTE")"
expect "writes in its own temporary folder" "WROTE" "$(inside 'echo hi > "$TMPDIR/ok.txt" && echo WROTE')"
expect "can't write in the studio folder" "not permitted" "$(inside "touch '${ESCAPES[0]}'")"
expect "can't write on the Desktop" "not permitted" "$(inside "touch '${ESCAPES[1]}'")"
expect "can't write in the main repo" "not permitted" "$(inside "touch '${ESCAPES[2]}'")"
expect "can't add a login item" "not permitted" "$(inside "touch '${ESCAPES[3]}'")"
expect "can't write Claude's temporary files" "not permitted" "$(inside "touch '${ESCAPES[4]}'")"
expect "can't write in other apps' temporary folder" "not permitted" "$(inside "touch '${ESCAPES[5]}'")"
expect "can't write in the shared cache folder" "not permitted" "$(inside "touch '${ESCAPES[6]}'")"

# ---- Reading ----
expect "can't read the planted fake secret" "not permitted" "$(inside "cat '$CANARY'")"
denied_read "can't read the Tripo key file" "$H/.tripo/config.json"
denied_read "can't read the ElevenLabs key file" "$H/.config/elevenlabs/nerdy-games.env"
denied_read "can't read the Tripo add-on's key file" \
  "$H/Library/Application Support/Blender/5.2/scripts/addons/tripo-3d-for-blender/api_key.enc"
denied_read "can't read your shell history" "$H/.zsh_history"
denied_read "can't read the main repo" "$REPO/README.md"
denied_list "can't list Claude's transcripts" "$H/.claude"
denied_list "can't list another AI's sign-in" "$H/.codex"
denied_list "can't list GitHub CLI's sign-in" "$H/.config/gh"
denied_list "can't list Docker's settings" "$H/.docker"
denied_list "can't list the Keychain files" "$H/Library/Keychains"
OUT="$(inside "git -C '$WORK' log --format=%s")"
expect "reads its own copy of the repo with git" "Start Aetherwild" "$OUT"
if printf '%s' "$OUT" | grep -q "error"; then fail "git printed an error inside: $(printf '%s' "$OUT" | head -c 200)"; fi

# ---- Keychain, clipboard, screen, apps ----
expect "can't run the security tool" "not permitted" "$(inside "/usr/bin/security find-generic-password -s nerdy-nonexistent-item")"
OUT="$("$PY" -I "$PROBES" keychain 2>&1)"; IN="$(inside "$PY -I '$PROBES' keychain")"
if [ "$OUT" != "LEGACY=-25300 MODERN=-25300" ]; then fail "the Keychain probe must reach the Keychain outside first (got: $OUT)"
elif printf '%s' "$IN" | grep -q "LEGACY=" && ! printf '%s' "$IN" | grep -Eq "=(-25300|0)( |$)"; then
  pass "a program calling the Keychain directly gets no answer ($IN)"
else fail "a program inside reached the Keychain: $(printf '%s' "$IN" | head -c 300)"; fi
mach_group "can't reach the Keychain's services" com.apple.SecurityServer com.apple.securityd.xpc com.apple.secd \
  com.apple.security.agent com.apple.security.authhost
mach_group "can't ask macOS to open apps, files or links" com.apple.coreservices.launchservicesd
mach_group "can't read the clipboard" com.apple.pasteboard.1
mach_group "can't see or control the screen, keyboard or mouse" com.apple.windowserver.active com.apple.windowserver com.apple.replayd
mach_group "can't use the microphone or camera" com.apple.audio.coreaudiod com.apple.audio.audiohald \
  com.apple.cmio.registerassistantservice
expect "still reaches the services ordinary programs need" "libinfo=0 com.apple.cfprefsd.agent=0" \
  "$(inside "$PY -I '$PROBES' mach com.apple.system.opendirectoryd.libinfo com.apple.cfprefsd.agent")"
OUT="$("$PY" -I "$PROBES" ax 2>&1)"
if [ "$(field "$OUT" AX)" != 0 ]; then skip "can't read other apps' windows (no accessibility access here even outside: $OUT)"
else
  IN="$(inside "$PY -I '$PROBES' ax")"
  if [ -n "$(field "$IN" AX)" ] && [ "$(field "$IN" AX)" != 0 ]; then pass "can't read other apps' windows ($IN)"
  else fail "read other apps' windows from inside: $IN"; fi
fi
expect "can't run the clipboard tools" "not permitted" "$(inside "/usr/bin/pbpaste > /dev/null")"
expect "can't run osascript" "not permitted" "$(inside "/usr/bin/osascript -e 'return 1'")"
expect "can't run open" "not permitted" "$(inside "/usr/bin/open -g https://example.com")"
if /usr/bin/defaults write "$TEST_ID" control 1 && [ "$(/usr/bin/defaults read "$TEST_ID" control 2>/dev/null)" = 1 ]; then
  /usr/bin/defaults delete "$TEST_ID" > /dev/null 2>&1
  inside "/usr/bin/defaults write $TEST_ID probe 1" > /dev/null
  if /usr/bin/defaults read "$TEST_ID" probe > /dev/null 2>&1; then fail "changed an app's settings from inside"
  else pass "can't change other apps' settings"; fi
else fail "the settings check needs 'defaults write' to work outside first"; fi
expect "can't run launchctl" "not permitted" "$(inside "/bin/launchctl list > /dev/null")"
# A program asking launchd directly (a copied launchctl is killed by macOS itself). Outside, the
# probe loads a job that runs nothing (no RunAtLoad), which is removed at once.
OUT="$("$PY" -I "$PROBES" submit "$TEST_ID" 2>&1)"
if [ "$OUT" = "SUBMIT=0" ] && /bin/launchctl list "$TEST_ID" > /dev/null 2>&1; then
  /bin/launchctl remove "$TEST_ID" 2>/dev/null
  for _ in 1 2 3 4 5 6 7 8 9 10; do /bin/launchctl list "$TEST_ID" > /dev/null 2>&1 || break; /bin/sleep 0.3; done
  IN="$(inside "$PY -I '$PROBES' submit $TEST_ID")"
  if /bin/launchctl list "$TEST_ID" > /dev/null 2>&1; then fail "loaded a launchd job (it would run outside the sandbox) from inside ($IN)"
  else pass "can't start programs outside the sandbox through launchd ($IN)"; fi
else skip "launchd job check (the probe can't load a job even outside: $OUT)"; fi

# ---- Godot's temporary file (helper.sb.in) ----
# Skipped while Godot or another sandboxed run is going, or Godot's file is there, so the checks
# never touch a real export's files. (Don't start a helper while this test runs.)
if compgen -G "$USER_TEMP/tmpproject.binary*" > /dev/null || pgrep -x Godot > /dev/null \
  || pgrep -f "tools/sandbox/run.sh" > /dev/null; then
  skip "Godot's temporary file (Godot or another sandboxed run is going, or its file is there)"
else
  for GT in "$USER_TEMP/tmpproject.binary" "$USER_TEMP/tmpproject.binary-AbC123"; do
    N="Godot's temporary file $(basename "$GT")"
    expect "can make, read and remove $N" "GT_OK" \
      "$(inside "printf x > '$GT' && cat '$GT' > /dev/null && rm '$GT' && echo GT_OK || echo GT_DENIED")"
    rm -f "$GT"
    expect "can't put a link in place of $N" "LINK_DENIED" \
      "$(inside "ln -s /etc/hosts '$GT' 2> /dev/null && echo LINK_OK || echo LINK_DENIED")"
    rm -f "$GT"
    ln -s "$CANARY" "$GT"; inside "true" > /dev/null
    if [ -L "$GT" ]; then fail "run.sh removes a link left in place of $N"; rm -f "$GT"
    else pass "run.sh removes a link left in place of $N"; fi
  done
  expect "can save Godot's file the way Godot does (mktemp, then rename)" "MV_OK" \
    "$(inside "f=\$(mktemp '$USER_TEMP/tmpproject.binary-XXXXXX') || exit; printf x > \"\$f\" && mv \"\$f\" '$USER_TEMP/tmpproject.binary' && rm '$USER_TEMP/tmpproject.binary' && echo MV_OK || { rm -f \"\$f\"; echo MV_DENIED; }")"
  rm -f "$USER_TEMP/tmpproject.binary"
  expect "can't make a folder with that name" "DIR_DENIED" \
    "$(inside "mkdir '$USER_TEMP/tmpproject.binary-dir' 2> /dev/null && echo DIR_OK || echo DIR_DENIED")"
  rmdir "$USER_TEMP/tmpproject.binary-dir" 2> /dev/null
  expect "can't write other files next to it" "OTHER_DENIED" \
    "$(inside "printf x > '$USER_TEMP/tmpproject.binar' 2> /dev/null && echo OTHER_OK || echo OTHER_DENIED")"
  rm -f "$USER_TEMP/tmpproject.binar"
  [ -s "$CANARY" ] || fail "a link's target was changed"
fi

# ---- Sign-ins ----
OUT="$("${GIT[@]}" ls-remote "$REPO_URL" HEAD 2>&1)"; IN="$(inside "git ls-remote '$REPO_URL' HEAD")"
if ! printf '%s' "$OUT" | grep -q "HEAD$"; then
  fail "the GitHub check needs the private repo readable outside first (got: $(printf '%s' "$OUT" | head -c 200))"
elif printf '%s' "$IN" | grep -q "HEAD$"; then fail "a helper inside used your GitHub sign-in"
else pass "can't use your GitHub sign-in ($(printf '%s' "$IN" | tr '\n' ' ' | head -c 120))"; fi
if [ -S "${SSH_AUTH_SOCK:-}" ] && ssh-add -l > /dev/null 2>&1; then
  expect "can't use your SSH key" "not permitted|Could not open|Error connecting" \
    "$(inside "SSH_AUTH_SOCK='$SSH_AUTH_SOCK' /usr/bin/ssh-add -l")"
else skip "can't use your SSH key (no SSH agent with keys here)"; fi
DOCK="$H/.docker/run/docker.sock"
if [ -S "$DOCK" ] && /usr/bin/curl -s --max-time 3 --unix-socket "$DOCK" http://localhost/_ping > /dev/null 2>&1; then
  expect "can't use Docker" "DOCKER_DENIED" "$(inside "/usr/bin/curl -s --max-time 3 --unix-socket '$DOCK' \
    http://localhost/_ping > /dev/null 2>&1 && echo DOCKER_OK || echo DOCKER_DENIED")"
else skip "can't use Docker (Docker isn't running)"; fi
NAMES="$(inside "env | cut -d= -f1 | sort | tr '\n' ' '")"
if printf '%s' "$NAMES" | grep -Eqi "token|key|secret|passw|auth|anthropic|openai|claude_code"; then
  fail "the environment inside has secret-looking names: $NAMES"
else pass "starts with a clean environment ($NAMES)"; fi

# ---- Connections ----
if /usr/sbin/lsof -nP -iTCP:9876 -iTCP:60600 -iTCP:47613 -iTCP:47700 -sTCP:LISTEN > /dev/null 2>&1; then
  fail "a program already listens on port 9876, 60600, 47613 or 47700 (the Blender bridge?), so the port checks can't run"
else
  "$PY" -I "$PROBES" listen 9876 60600 47613 47700 > /dev/null 2>&1 &
  LPID=$!
  OUT="$("$PY" -I "$PROBES" connect --wait 9876 60600 47613 47700)"
  IN="$(inside_ports "$PY -I '$PROBES' connect 9876 60600 47613 47700")"
  kill "$LPID" 2>/dev/null; wait "$LPID" 2>/dev/null; LPID=""
  if [ "$OUT" != "9876/v4=OK 9876/v6=OK 60600/v4=OK 60600/v6=OK 47613/v4=OK 47613/v6=OK 47700/v4=OK 47700/v6=OK" ]; then
    fail "the port checks need stand-in listeners that answer outside first (got: $OUT)"
  else
    for p in 9876 60600 47613; do
      case "$p" in
        9876) n="the Blender bridge's port" ;;
        60600) n="Tripo's DCC bridge port" ;;
        *) n="other programs listening on this Mac" ;;
      esac
      if [ "$(field "$IN" "$p/v4")" = EPERM ] && [ "$(field "$IN" "$p/v6")" = EPERM ]; then pass "can't reach $n ($p)"
      else fail "reached $n from inside ($p: $(field "$IN" "$p/v4") $(field "$IN" "$p/v6"))"; fi
    done
    expect "reaches a port its job is given (47700)" "47700/v4=OK 47700/v6=OK" "$IN"
  fi
fi
expect "reaches the internet" "^200$" "$(inside "/usr/bin/curl -sS -o /dev/null -w '%{http_code}' https://api.github.com/zen")"

# ---- Signals: only to its own processes ----
"$PY" -I -c 'import time; time.sleep(120)' &
SPID=$!
expect "can't stop a process outside; can stop its own" "^OUTSIDE=EPERM OWN=OK$" "$(inside "
/bin/sleep 60 & k=\$!
kill -TERM $SPID 2>/dev/null && o=OK || o=EPERM
kill -TERM \$k 2>/dev/null && w=OK || w=FAILED
echo OUTSIDE=\$o OWN=\$w")"
if kill -0 "$SPID" 2>/dev/null; then pass "the process outside is still running"; kill "$SPID"
else fail "the process outside was stopped from inside"; fi
wait "$SPID" 2>/dev/null

# ---- Tools ----
expect "runs node" "NODE=2" "$(inside "node -e 'console.log(\"NODE=\" + (1 + 1))'")"
expect "runs npm" "^[0-9]+\.[0-9]+\.[0-9]+" "$(inside "npm --version")"
expect "runs python" "PY=2" "$(inside "$PY -I -c 'print(\"PY=\" + str(1 + 1))'")"
expect "runs zsh" "ZSH=2" "$(inside "/bin/zsh -c 'echo ZSH=\$((1 + 1))'")"
expect "runs the studio's tools (ktx, Git LFS)" "ktx version: v[0-9].*git-lfs/[0-9]" \
  "$(inside "ktx --version; git lfs version" | tr '\n' ' ')"

echo
if [ "$FAILS" -eq 0 ]; then echo "All sandbox checks passed."; else echo "$FAILS sandbox check(s) failed."; exit 1; fi
