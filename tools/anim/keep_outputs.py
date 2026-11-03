"""Keeps a character's untagged outputs before a new round overwrites them: copies them, as they are, into
<out>/earlier-<NAME>/ (files already there are left alone, so running it twice is harmless). Tagged files
(climb-check-r4.json and the like) are never overwritten by a later round, so they stay where they are.
What it copies: character.json, grip_fit.json, climb-fit.json, <character>-climb.glb, test-trellis.glb, the two
videos, the run summaries without a tag, and the folders render/, logs/, source/ and work/.
Run: Blender -b --python-exit-code 1 --python tools/anim/keep_outputs.py -- --character CHAR.glb --as r4
"""
import os
import shutil
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402

C.setup()
NAME = C.opt("--as")
if not NAME:
    raise SystemExit("--as NAME is required (the round the outputs belong to, e.g. r4)")
OUT = C.out()
DEST = os.path.join(OUT, "earlier-" + NAME)
STEM = C.CHAR_NAME
files = ["character.json", "grip_fit.json", "climb-fit.json", "%s-climb.glb" % STEM, "test-trellis.glb",
         "climb-side.mp4", "climb-threequarter.mp4", "climb-check.json", "climb-check.md",
         "run-summary.json", "run-summary.md"]          # (round 7, Grok round 6 S3: the run summary too)
folders = ["render", "logs", "source", "work"]
copied, kept = 0, 0
os.makedirs(DEST, exist_ok=True)
for fn in files:
    src = os.path.join(OUT, fn)
    if not os.path.exists(src):
        continue
    dst = os.path.join(DEST, fn)
    if os.path.exists(dst):
        kept += 1
        continue
    shutil.copy2(src, dst)
    copied += 1
for d in folders:
    src = os.path.join(OUT, d)
    if not os.path.isdir(src):
        continue
    for root, _, names in os.walk(src):
        for fn in names:
            if fn.endswith(".blend1"):
                continue
            s = os.path.join(root, fn)
            t = os.path.join(DEST, os.path.relpath(s, OUT))
            if os.path.exists(t):
                kept += 1
                continue
            os.makedirs(os.path.dirname(t), exist_ok=True)
            shutil.copy2(s, t)
            copied += 1
print("kept the outputs of", C.rel(OUT), "in", C.rel(DEST), ": copied", copied, "files,", kept, "already there")
