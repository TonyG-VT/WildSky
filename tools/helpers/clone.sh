#!/bin/zsh
# Make a helper's own clone of this repo: ~/Code/nerdy-games/.helpers/JOB, on branch helper/JOB, from
# this repo's HEAD. See docs/runbooks/helpers.md.
#   tools/helpers/clone.sh JOB
# It also puts a .devin/config.json in the clone (kept out of git) that stops Devin reading other tools'
# settings, Claude's connectors among them. The file changes nothing for the other helpers.
set -euo pipefail
job=${1:?usage: tools/helpers/clone.sh JOB}
[[ $job =~ '^[a-z0-9][a-z0-9-]*$' ]] || { print -u2 "JOB must be lowercase letters, digits and dashes"; exit 1; }
export DEVELOPER_DIR=/Library/Developer/CommandLineTools PATH="$HOME/.local/bin:$PATH"
repo=${0:A:h:h:h}
dir=$HOME/Code/nerdy-games/.helpers/$job
[[ -e $dir ]] && { print -u2 "$dir already exists"; exit 1; }
mkdir -p ${dir:h}
# --no-hardlinks: a helper can't change this repo's object files through a shared link
git clone -q --no-hardlinks "$repo" "$dir"
git -C "$dir" checkout -q -b "helper/$job"
mkdir -p "$dir/.devin"
cat > "$dir/.devin/config.json" <<'EOF'
{
  "read_config_from": {
    "claude": false,
    "cursor": false,
    "windsurf": false,
    "copilot": false,
    "opencode": false,
    "zed": false
  }
}
EOF
print '.devin/' >> "$dir/.git/info/exclude"
print "$dir on helper/$job from $(git -C "$repo" rev-parse --short HEAD)"
