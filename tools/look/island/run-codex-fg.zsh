#!/bin/zsh
# usage: run-codex-fg.zsh WS IMAGE...   Runs a Codex picture job in WS (prompt.md there) in the foreground,
# connectors off, attaching the images (five at most). Start it as a background command of the caller when
# nohup will not detach ("can't detach from console"). Its log goes to WS/job/log, its last message to WS/job/out.md.
set -u
N=/Users/tony.guillaro/.local/bin/nerdy
AW=$HOME/Code/nerdy-games/aetherwild
WS=$1; shift
OFF=("${(@f)$($AW/tools/helpers/codex-off.py)}") || { echo "codex-off failed: Codex not started"; exit 1; }
IMGS=()
for f in "$@"; do IMGS+=(-i "$f"); done
mkdir -p $WS/job $WS/out
cd $WS
echo $$ > $WS/job/pid
exec $N ai-accounts codex 1 exec -m gpt-6.2-astra -c model_reasoning_effort=ultra "${OFF[@]}" -C $WS -s workspace-write --skip-git-repo-check "${IMGS[@]}" -o $WS/job/out.md --json - < $WS/prompt.md > $WS/job/log 2>&1
