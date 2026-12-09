"""m02_rulers.py: the line-up crops with a line every 10 cm of real height (thick every 50 cm), for reading landmarks."""
import json, os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(__file__))
from imgio import load, save
L = json.load(open('work/lineup.json'))
for n in ['gale', 'mara', 'bea']:
    a = load(f'work/crop_{n}.png').astype(float)
    for k in range(0, 21):
        r = int(round(L['ground_row'] - k * 0.1 * L['px_per_m'])) - 300
        if 0 <= r < a.shape[0]:
            t = 3 if k % 5 == 0 else 1
            a[r:r+t, :, :] = a[r:r+t, :, :] * 0.3 + np.array([255, 0, 0]) * 0.7
    save(f'work/ruler_{n}.png', a[::2, ::2])
