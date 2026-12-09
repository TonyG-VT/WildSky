"""m01_heights.py: each person's height in the passed line-up (look/4k/cast-people-4k.png), on its own metre lines
(1.5 m, 1 m and 50 cm labels at rows 712, 1083 and 1455; ground at 1826.5: 742.5 px a metre), and the outline width
per 1 cm band. Writes work/lineup.json and work/crop_<name>.png."""
import json, os, subprocess, sys
import numpy as np
LOOK = os.path.expanduser('~/ai-runs/aetherwild-demo/look')
def load(p):
    w, h = map(int, subprocess.run(['/opt/homebrew/bin/ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', p], capture_output=True, text=True).stdout.strip().split(','))
    raw = subprocess.run(['/opt/homebrew/bin/ffmpeg', '-v', 'error', '-i', p, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], capture_output=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(float)
im = load(os.path.join(LOOK, '4k', 'cast-people-4k.png'))
H, W, _ = im.shape
PXM = (1455 - 712) / 1.0   # px per metre from the 50 cm and 1.5 m labels
GROUND = 1455 + 0.5 * PXM
bgcol = np.array([239., 232., 222.])
cols = {'gale': (760, 1360), 'mara': (1360, 1960), 'bea': (3150, 3620), 'rafi': (300, 760)}
out = {'px_per_m': PXM, 'ground_row': GROUND}
for name, (a, b) in cols.items():
    sub = im[300:1900, a:b]
    # the background is a soft gradient: compare against each row's own median (the person is a minority of the row)
    med = np.median(im[300:1900, :], axis=1)[:, None, :]
    m = np.abs(sub - med).sum(2) > 45
    # ignore the dashed lines: a row that is >70 % filled across the whole picture width is a line, not a person
    rowfill = (np.abs(im[300:1900] - med).sum(2) > 45).mean(1)
    m[rowfill > 0.5] = False
    rr = np.where(m.sum(1) > 4)[0]
    top = int(rr.min()) + 300
    widths = []
    for z_cm in range(0, 200):
        r = int(round(GROUND - z_cm / 100 * PXM)) - 300
        if r < 0 or r >= m.shape[0]: break
        xs = np.where(m[r])[0]
        widths.append([z_cm, int(xs.min()) + a if len(xs) else None, int(xs.max()) + a if len(xs) else None])
    out[name] = {'top_row': top, 'height_m': round((GROUND - top) / PXM, 4), 'widths': widths}
    subprocess.run(['/opt/homebrew/bin/ffmpeg', '-y', '-v', 'error', '-i', os.path.join(LOOK, '4k', 'cast-people-4k.png'), '-vf', f'crop={b-a}:{1900-300}:{a}:300', f'work/crop_{name}.png'])
json.dump(out, open('work/lineup.json', 'w'), indent=0)
for n in cols: print(n, out[n]['top_row'], out[n]['height_m'])
