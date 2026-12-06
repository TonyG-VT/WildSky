#!/bin/bash
# The program nerdy ai-accounts starts for an M1 engine team whose AI runs whole inside the team sandbox (a
# Claude or Devin team). tools/helpers/team-loop.py sets it as CLAUDE_BIN or DEVIN_BIN, so nerdy picks the
# account outside the sandbox (a Claude slot's token comes from the Keychain there) and the AI itself starts
# inside tools/helpers/team-sandbox.sh. TEAM_CLONE names the team's clone and TEAM_TOOL the AI.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd -P)"
: "${TEAM_CLONE:?TEAM_CLONE names the team clone}" "${TEAM_TOOL:?TEAM_TOOL is claude or devin}"
case "$TEAM_TOOL" in
  claude)
    # A Claude team has a slot of its own (nerdy ai-accounts claude N, N >= 2), whose folder stays open.
    : "${CLAUDE_CONFIG_DIR:?a Claude team runs on a slot of its own: nerdy ai-accounts claude N, N >= 2}"
    B="$(ls -d "$HOME/Library/Application Support/Claude/claude-code"/*/*/claude.app/Contents/MacOS/claude 2>/dev/null \
      | sort -t/ -k8,8V | tail -1)"
    [ -x "$B" ] || { echo "team-tool.sh: Claude Code isn't in the Claude app's folder" >&2; exit 2; }
    exec "$HERE/team-sandbox.sh" --config-dir "$CLAUDE_CONFIG_DIR" "$TEAM_CLONE" -- "$B" "$@" ;;
  devin)
    # Devin's sign-in and sessions (account 1: ~/.local/share/devin) and its settings stay open.
    exec "$HERE/team-sandbox.sh" --open "$HOME/.local/share/devin" --open "$HOME/.config/devin" "$TEAM_CLONE" \
      -- /opt/homebrew/bin/devin "$@" ;;
  *) echo "team-tool.sh: TEAM_TOOL must be claude or devin, not $TEAM_TOOL" >&2; exit 64 ;;
esac
