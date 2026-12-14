"""How much surface texture the paint and the brass show in a picture at Look C's camera, as numbers.

~/.local/opt/coacd-1.0.14/bin/python -I texture_measure.py OUT.json [--frame=WxH] [--box=x0,x1,y0,y1] NAME=PICTURE ...

--frame is the design picture's size (default 900x800, the digger's); --box a box in that frame round the part to
measure (default: the digger's hull). The hue ranges under CLASSES are the digger's orange paint and its brass: give
another body's colours their own ranges (measure them on its design picture first).

Each picture is brought to Look C's own scale (900 x 800, the kept crop ref/look-c.png; a 5400 x 4800 engine picture
is 6 times that) and measured inside one box round the hull, on pixels of one class (as the lessons' colours.py:
paint is hue 5-32 deg, S > 0.45, V > 0.22; brass is hue 32-62, 0.22 < S < 0.85, V > 0.12) whose 9 x 9 neighbourhood
is at least 90% the same class, so edges, rivets and seams stay out.
  tone    p10 / p50 / p90 of luminance and the mean colour (sRGB 0-255): the colour must not move
  grain   the median and the p90 of |luminance - its 9 x 9 mean|: fine speckle
  mottle  the spread (std) of (9 x 9 mean - 41 x 41 mean): soft patches one to four centimetres across
  dark    share of pixels more than 10 levels darker than their 9 x 9 mean (chips, specks, scratches); pale: lighter
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import uniform_filter

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pixels import read  # noqa: E402

BOX = (80, 610, 235, 530)        # x0, x1, y0, y1 in the 900 x 800 frame: the hull with its band
FW, FH = 900, 800
CLASSES = {'paint': lambda h, s, v: (h >= 5) & (h <= 32) & (s > 0.45) & (v > 0.22),
           'brass': lambda h, s, v: (h > 32) & (h <= 62) & (s > 0.22) & (s < 0.85) & (v > 0.12)}


def hsv(im):
    r, g, b = (im[..., i] / 255.0 for i in range(3))
    mx, mn = np.maximum.reduce([r, g, b]), np.minimum.reduce([r, g, b])
    d = mx - mn + 1e-9
    h = np.where(mx == r, (g - b) / d % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, np.where(mx > 0, (mx - mn) / (mx + 1e-9), 0), mx


def to_frame(path):
    im = read(path, 3).astype(np.float64)
    h, w = im.shape[:2]
    k = w // FW
    if k > 1:                    # box-average whole pixels: 5400 x 4800 -> 900 x 800
        im = im[:FH * k, :FW * k].reshape(FH, k, FW, k, 3).mean(axis=(1, 3))
    return im


def masked_mean(x, m, size):
    den = uniform_filter(m.astype(np.float64), size, mode='constant')
    return uniform_filter(x * m, size, mode='constant') / np.maximum(den, 1e-9), den


def measure(im, pick):
    x0, x1, y0, y1 = BOX
    im = im[y0:y1, x0:x1]
    lum = im @ np.array([0.2126, 0.7152, 0.0722])
    m = pick(*hsv(im))
    near, share = masked_mean(lum, m, 9)
    far, _ = masked_mean(lum, m, 41)
    inner = m & (share > 0.9)
    if inner.sum() < 400:
        return None
    hp = (lum - near)[inner]
    px, l = im[inner], lum[inner]
    return {'pixels': int(inner.sum()),
            'tone': {'p10': round(float(np.percentile(l, 10)), 1), 'p50': round(float(np.percentile(l, 50)), 1),
                     'p90': round(float(np.percentile(l, 90)), 1), 'mean_rgb': [round(float(v), 1) for v in px.mean(axis=0)]},
            'grain': {'median': round(float(np.median(np.abs(hp))), 2), 'p90': round(float(np.percentile(np.abs(hp), 90)), 2)},
            'mottle': round(float((near - far)[inner].std()), 2),
            'dark': round(float((hp < -10).mean()), 4), 'pale': round(float((hp > 10).mean()), 4)}


args = sys.argv[2:]
while args and args[0].startswith('--'):
    opt = args.pop(0)
    if opt.startswith('--box='):                   # another box: --box=x0,x1,y0,y1
        BOX = tuple(int(v) for v in opt[6:].split(','))
    elif opt.startswith('--frame='):               # another design picture's size: --frame=WxH
        FW, FH = (int(v) for v in opt[8:].split('x'))
    else:
        raise SystemExit(f'unknown option {opt}')
out = {}
for item in args:
    name, _, path = item.partition('=')
    im = to_frame(path)
    out[name] = {k: measure(im, f) for k, f in CLASSES.items()}
    for k, v in out[name].items():
        if v:
            print(f"{name:14s} {k:5s} n {v['pixels']:6d}  tone {v['tone']['p10']:5.1f} {v['tone']['p50']:5.1f} {v['tone']['p90']:5.1f}"
                  f"  rgb {v['tone']['mean_rgb']}  grain {v['grain']['median']:.2f} / {v['grain']['p90']:.2f}"
                  f"  mottle {v['mottle']:.2f}  dark {v['dark'] * 100:.2f}%  pale {v['pale'] * 100:.2f}%")
Path(sys.argv[1]).write_text(json.dumps(out, indent=1))
