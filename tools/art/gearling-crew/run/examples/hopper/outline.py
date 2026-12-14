"""The dome's outline in the hopper's crop (leftmost, rightmost and topmost painted pixel by row and column).

~/.local/opt/coacd-1.0.14/bin/python -I outline.py CROP.png    (writes outline_rows.npy and outline_cols.npy in the
current folder, for dome_fit.py)
"""
import sys
from pathlib import Path
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
import pixels
im = pixels.read(sys.argv[1], channels=4)[..., :3].astype(float)
bg = np.median(im[200:260, 300:600].reshape(-1, 3), axis=0)
print('background', bg)
chroma = im.max(-1) - im.min(-1)
dark = (bg.mean() - im.mean(-1))
obj = (dark > 45) | ((chroma > 14) & (dark > 12))
def edge(v, sub=True):
    return v
rows = {}
for y in range(272, 394):
    xs = np.nonzero(obj[y, 300:600])[0]
    if len(xs):
        # skip the dotted line: need a run of at least 6 object pixels
        run = np.split(xs, np.nonzero(np.diff(xs) > 1)[0] + 1)
        run = [r for r in run if len(r) >= 6]
        if run:
            rows[y] = (300 + run[0][0], 300 + run[-1][-1])
cols = {}
for x in range(322, 552, 2):
    ys = np.nonzero(obj[262:400, x])[0]
    if len(ys):
        run = np.split(ys, np.nonzero(np.diff(ys) > 1)[0] + 1)
        run = [r for r in run if len(r) >= 6]
        if run:
            cols[x] = 262 + run[0][0]
np.save('outline_rows.npy', np.array([(y, a, b) for y, (a, b) in sorted(rows.items())]))
np.save('outline_cols.npy', np.array(sorted(cols.items())))
for y in sorted(rows)[::4]:
    print(y, rows[y])
print('top by column:', [(x, cols[x]) for x in sorted(cols)[::6]])
