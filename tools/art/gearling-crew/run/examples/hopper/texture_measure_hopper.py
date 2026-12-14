"""The kit's run/texture_measure.py for the hopper's colours: Look C's midnight-blue paint and its bronze.

~/.local/opt/coacd-1.0.14/bin/python -I texture_measure_hopper.py OUT.json [--box=x0,x1,y0,y1] NAME=PICTURE ...

The kit's script holds the digger's hue ranges (orange paint, yellow brass), so this body brings its own, measured on
its design picture first (work/ref/hopper-crop.png, 900 x 800): the paint is hue 206-226 deg (middle 213), S 0.14-0.35,
V 0.21-0.51; the bronze is hue 26-38 deg (middle 33), S 0.26-0.61, V 0.20-0.56. Everything else (the frame, the 9 x 9
and 41 x 41 means, the numbers printed) is the kit's, so the two scripts' numbers can be read side by side.
  tone    p10 / p50 / p90 of luminance and the mean colour (sRGB 0-255)
  grain   the median and the p90 of |luminance - its 9 x 9 mean|: fine speckle
  mottle  the spread (std) of (9 x 9 mean - 41 x 41 mean): soft patches one to four centimetres across
  dark    share of pixels more than 10 levels darker than their 9 x 9 mean (chips, specks, scratches); pale: lighter
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.ndimage import uniform_filter

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from pixels import read  # noqa: E402

BOX = (120, 800, 180, 770)       # x0, x1, y0, y1 in the 900 x 800 frame: the whole body
FW, FH = 900, 800
CLASSES = {'paint': lambda h, s, v: (h >= 200) & (h <= 232) & (s > 0.10) & (s < 0.50) & (v > 0.12),
           'brass': lambda h, s, v: (h >= 22) & (h <= 42) & (s > 0.20) & (s < 0.85) & (v > 0.12)}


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
    hue, sat, val = hsv(im)
    m = pick(hue, sat, val)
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
            'hsv': {'hue': round(float(np.median(hue[inner])), 1), 'sat': round(float(np.median(sat[inner])), 3),
                    'val': round(float(np.median(val[inner])), 3)},
            'grain': {'median': round(float(np.median(np.abs(hp))), 2), 'p90': round(float(np.percentile(np.abs(hp), 90)), 2)},
            'mottle': round(float((near - far)[inner].std()), 2),
            'dark': round(float((hp < -10).mean()), 4), 'pale': round(float((hp > 10).mean()), 4)}


args = sys.argv[2:]
while args and args[0].startswith('--'):
    opt = args.pop(0)
    if opt.startswith('--box='):                   # another box: --box=x0,x1,y0,y1
        BOX = tuple(int(v) for v in opt[6:].split(','))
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
                  f"  rgb {v['tone']['mean_rgb']}  hsv {v['hsv']['hue']:5.1f} {v['hsv']['sat']:.3f} {v['hsv']['val']:.3f}"
                  f"  grain {v['grain']['median']:.2f} / {v['grain']['p90']:.2f}"
                  f"  mottle {v['mottle']:.2f}  dark {v['dark'] * 100:.2f}%  pale {v['pale'] * 100:.2f}%")
Path(sys.argv[1]).write_text(json.dumps(out, indent=1))
