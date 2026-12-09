"""m03_colours.py: median colours of small patches of the passed line-up (look/4k/cast-people-4k.png), picked on the
half-size ruler crops (x, y in work/ruler_NAME.png); writes work/colours.json (sRGB 0-255 and linear 0-1)."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from imgio import load
im = load(os.path.expanduser('~/ai-runs/aetherwild-demo/look/4k/cast-people-4k.png')).astype(float)
X0 = {'gale': 760, 'mara': 1360, 'bea': 3150}
P = {
 'gale': {'coat': (40, 470), 'coat2': (230, 560), 'sweater': (145, 330), 'scarf': (162, 300), 'trousers': (110, 600), 'boots': (95, 700),
          'boot_cuff': (92, 655), 'cap': (150, 140), 'cap_band': (150, 176), 'badge': (150, 143), 'hair': (106, 215), 'braid': (110, 280),
          'skin': (175, 225), 'cheek': (128, 213), 'belt': (130, 408), 'buckle': (150, 405), 'spyglass': (232, 450), 'rope': (175, 470),
          'hand': (30, 505), 'lips': (150, 233), 'brow': (127, 196), 'button': (98, 375)},
 'mara': {'skin': (172, 260), 'hair': (150, 150), 'headband': (150, 195), 'shirt': (110, 330), 'shirt_shadow': (150, 400), 'trousers': (110, 540),
          'patch': (95, 605), 'cuff': (90, 665), 'boots': (75, 725), 'laces': (80, 700), 'belt': (150, 440), 'pouch': (215, 495),
          'hammer_head': (78, 455), 'hammer_handle': (66, 520), 'rope': (95, 520), 'wrench': (195, 455), 'wristband': (38, 455), 'hand': (25, 505),
          'lips': (150, 285), 'cheek': (125, 262)},
 'bea': {'skin': (130, 285), 'cheek': (95, 275), 'hat': (60, 255), 'hat_band': (112, 228), 'hair': (75, 290), 'jacket': (40, 400),
         'apron': (110, 560), 'apron2': (60, 480), 'skirt': (40, 650), 'socks': (70, 712), 'clogs': (55, 745), 'belt': (80, 430),
         'scale': (140, 500), 'toggle': (112, 343), 'hand': (12, 500), 'lips': (115, 300)},
}
out = {}
for name, pts in P.items():
    out[name] = {}
    for k, (xh, yh) in pts.items():
        x = X0[name] + 2 * xh; y = 300 + 2 * yh
        patch = im[y - 3:y + 4, x - 3:x + 4].reshape(-1, 3)
        c = np.median(patch, 0)
        lin = np.where(c / 255 <= 0.04045, c / 255 / 12.92, ((c / 255 + 0.055) / 1.055) ** 2.4)
        out[name][k] = {'srgb': [int(v) for v in c], 'linear': [round(float(v), 4) for v in lin]}
json.dump(out, open('work/colours.json', 'w'), indent=0)
for n in out:
    print(n, {k: v['srgb'] for k, v in out[n].items()})
