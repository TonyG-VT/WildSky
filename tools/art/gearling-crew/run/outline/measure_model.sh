#!/bin/zsh
set -euo pipefail
proof_dir="${0:A:h}"
source_blend="${1:A}"
label="$2"
studio="$HOME/Code/nerdy-games/.blender-studio/blender.sh"
python="$HOME/.local/opt/coacd-1.0.14/bin/python"
"$studio" -b --disable-autoexec --offline-mode "$source_blend" --python-exit-code 1 --python "$proof_dir/render_matched.py" -- "$proof_dir/$label-beauty.png" 2 > "$proof_dir/$label-render.log" 2>&1
"$python" -I "$proof_dir/check_shape.py" "$label"
if [[ -e "$proof_dir/../eyes/$label-full.json" ]]; then
  "$python" -I "$proof_dir/eye_guides.py" "$label" "$proof_dir/../eyes/$label-full.json"
fi
