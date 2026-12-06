"""Writes a copy of a character GLB that keeps only its climb_* animations, for the motion proof's clearance referee
(clearance_check.py), which checks every clip in the file it is given against the trellis. Nodes, skin, meshes and the
binary chunk are kept byte for byte; only the animation list is cut.

Usage: /opt/homebrew/bin/python3 -I -B climb_only.py IN.glb OUT.glb
"""

import copy
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gltf_io  # noqa: E402


def main():
    src, dst = sys.argv[1:3]
    g = gltf_io.GLB(src)
    js = copy.deepcopy(g.json)
    js["animations"] = [a for a in js.get("animations", []) if a.get("name", "").startswith("climb_")]
    gltf_io.write_glb(dst, js, g.bin)
    print(f"climb_only: {len(js['animations'])} clips -> {dst}: {', '.join(a['name'] for a in js['animations'])}")


if __name__ == "__main__":
    main()
