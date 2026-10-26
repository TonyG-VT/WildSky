#!/bin/zsh
# Make a helper's own clone of this repo: ~/Code/nerdy-games/.helpers/JOB, on branch helper/JOB, from
# this repo's HEAD. See docs/runbooks/helpers.md.
#   tools/helpers/clone.sh JOB
# It also puts a .devin/config.json in the clone (kept out of git) that stops Devin reading other tools'
# settings, Claude's connectors among them. The file changes nothing for the other helpers. And it gives
# the clone its own copy of node_modules, so the slice check and the npm tools run there. No git hook runs
# in the clone (its core.hooksPath is /dev/null); the checks run when its work is merged and pushed.
set -euo pipefail
job=${1:?usage: tools/helpers/clone.sh JOB}
[[ $job =~ '^[a-z0-9][a-z0-9-]*$' ]] || { print -u2 "JOB must be lowercase letters, digits and dashes"; exit 1; }
export DEVELOPER_DIR=/Library/Developer/CommandLineTools PATH="$HOME/.local/bin:$PATH"
repo=${0:A:h:h:h}
dir=$HOME/Code/nerdy-games/.helpers/$job
[[ -e $dir ]] && { print -u2 "$dir already exists"; exit 1; }
[[ -L $repo/node_modules ]] && { print -u2 "$repo/node_modules is a link; make it a real folder (npm ci) first"; exit 1; }
mkdir -p ${dir:h}
# --no-hardlinks: a helper can't change this repo's object files through a shared link. core.hooksPath is
# set before the checkout, so no hook runs in the clone, even one a global setting or git's templates add.
git clone -q --no-hardlinks -c core.hooksPath=/dev/null "$repo" "$dir"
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
if [[ -d $repo/node_modules ]]; then
  # -c makes an APFS copy-on-write copy: instant, and a helper's changes to it never reach this repo's copy.
  # cp keeps links as links, and one that leads out of the copy (npm link makes such links) would let a
  # helper change files outside its clone. If there is one, or a link to nothing (whose end can't be checked),
  # the copy is removed and this stops.
  cp -cR "$repo/node_modules" "$dir/node_modules"
  copy=${dir:A}/node_modules
  for link in $copy/**/*(N@D); do
    target=$(readlink -- $link)
    if [[ $target == /* || ! -e $link || ${link:A} != $copy/* ]]; then
      rm -rf -- $copy
      print -u2 "$link leads out of the copy or to nothing (to $target), so the copy was removed. Take that link out of $repo/node_modules (npm ci rebuilds the folder), delete $dir and run this again."
      exit 1
    fi
  done
fi
print "$dir on helper/$job from $(git -C "$repo" rev-parse --short HEAD)"
