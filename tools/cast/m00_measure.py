"""m00_measure.py: measure the passed cast picture (look/4k/cast-people-4k.png): each person's height on the picture's
own metre lines, and the per-row outline of each person's own design picture (look/cast/<name>.jpg), scaled to metres.
Run: ~/.local/opt/coacd-1.0.14/bin/python -I m00_measure.py OUTDIR
Reads pictures through ffmpeg (no PIL here)."""
import json, os, subprocess, sys
import numpy as np
OUT = sys.argv[1]
LOOK = os.path.expanduser('~/ai-runs/aetherwild-demo/look')
def load(p):
    w, h = map(int, subprocess.run(['/opt/homebrew/bin/ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout.strip().split(','))
    raw = subprocess.run(['/opt/homebrew/bin/ffmpeg', '-v', 'error', '-i', p, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(float)
res = {}
# ---- the line-up: metre lines and each person's top and sole
im = load(os.path.join(LOOK, '4k', 'cast-people-4k.png'))
H, W, _ = im.shape
bg = np.median(im[int(0.3*H):int(0.32*H), int(0.02*W):int(0.04*W)].reshape(-1, 3), 0)
# dashed metre lines: rows where many pixels in the left margin (x 0.06-0.08 W) are darker than bg
res['lineup_size'] = [W, H]
res['bg'] = bg.tolist()
d = np.abs(im - bg).sum(2)
mask = d > 60
# ground: the floor band starts where the background changes to the floor tone; find each person by columns
cols = {'rafi': (0.07, 0.20), 'gale': (0.20, 0.36), 'mara': (0.36, 0.51), 'plum': (0.51, 0.67), 'orin': (0.67, 0.81), 'bea': (0.81, 0.95)}
# metre lines: look in the strip x in [0.04, 0.075] for rows with dark pixels (the labels '1.5 m', '1 m', '50 cm')
lab = mask[:, int(0.035*W):int(0.075*W)].sum(1)
rows = np.where(lab > 3)[0]
groups = []
for r in rows:
    if groups and r - groups[-1][-1] <= 2: groups[-1].append(r)
    else: groups.append([r])
res['label_rows'] = [[int(g[0]), int(g[-1])] for g in groups]
# dashed line rows: in the empty gap between persons (x 0.195-0.205 W) look for thin dark rows
gap = d[:, int(0.968*W):int(0.985*W)].mean(1)
lines = [int(r) for r in np.where(gap > 12)[0]]
res['dash_rows'] = lines[:60]
per = {}
for name, (a, b) in cols.items():
    sub = mask[:int(0.86*H), int(a*W):int(b*W)]
    rr = np.where(sub.sum(1) > 2)[0]
    per[name] = {'top_row': int(rr.min()), 'bottom_row': int(rr.max())}
res['lineup'] = per
json.dump(res, open(os.path.join(OUT, 'lineup_raw.json'), 'w'), indent=1)
print(json.dumps(res, indent=1)[:3000])
