"""Cut named frames out of a film and lay one crop of each on a labelled sheet.

python3 -I film_sheet.py FILM.mp4 OUT_DIR SHEET.png "Title" COLS CELL_W CELL_H X Y W H FRAME[:label] ...

A FRAME may be a range A-B (every frame from A to B). Frames count from 0; frame n of a film made by the test page
shows the game clock at (n + 1) / 30 s. The sheet is made by grid_sheet.mjs beside this file, run from the lane's root (sharp lives there).
"""
import json
import os
import subprocess
import sys

LANE = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', '..'))
SHEET = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'grid_sheet.mjs')
NODE = os.path.expanduser('~/.local/share/fnm/aliases/default/bin/node')

film, out_dir, sheet = (os.path.abspath(v) for v in sys.argv[1:4])
title = sys.argv[4]
cols, cw, ch, x, y, w, h = (int(v) for v in sys.argv[5:12])
os.makedirs(out_dir, exist_ok=True)
stem = os.path.splitext(os.path.basename(film))[0]
wanted = []
for item in sys.argv[12:]:
    spec, _, label = item.partition(':')
    if '-' in spec:
        a, b = (int(v) for v in spec.split('-'))
        wanted += [(n, label) for n in range(a, b + 1)]
    else:
        wanted.append((int(spec), label))
tiles = []
for n, label in wanted:
    png = os.path.join(out_dir, f'{stem}-f{n:04d}.png')
    if not os.path.exists(png):
        subprocess.run(['/opt/homebrew/bin/ffmpeg', '-nostdin', '-y', '-loglevel', 'error', '-i', film, '-vf',
                        f'select=eq(n\\,{n})', '-vframes', '1', png], check=True)
    text = f'f{n} t={(n + 1) / 30:.3f}' + (f' {label}' if label else '')
    tiles.append({'file': png, 'crop': [x, y, w, h], 'label': text})
spec_path = os.path.join(out_dir, os.path.splitext(os.path.basename(sheet))[0] + '.spec.json')
json.dump({'out': sheet, 'title': title, 'cols': cols, 'cell': [cw, ch], 'tiles': tiles}, open(spec_path, 'w'), indent=1)
subprocess.run([NODE, SHEET, spec_path], check=True, cwd=LANE)
