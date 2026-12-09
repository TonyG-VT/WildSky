"""f02_params.py: the boy's face landmarks (params.json brows, cheeks, chin, given at his size in his front view)
carried onto a person's head by the shared topology: each landmark's nearest front point on the boy's body gives a
point index, and the same index on her body is her landmark (the small offset scaled by the two heads' heights).
  ~/.local/opt/coacd-1.0.14/bin/python -I f02_params.py RUN NAME SOLE"""
import json, os, sys
import numpy as np
RUN, NAME, SOLE = sys.argv[1], sys.argv[2], float(sys.argv[3])
boy = np.load(os.path.expanduser('~/ai-runs/char-proof/build/rig/work/body.npz'))
her = np.load(os.path.join(RUN, 'rig-' + NAME, 'work', 'body.npz'))
fs = boy['facesets']; q = boy['quads']
bco = boy['co']; hco = her['co'].copy(); hco[:, 2] += SOLE
n = len(bco)
vs = [set() for _ in range(n)]
for f, k in zip(q, fs):
    for v in f:
        vs[v].add(int(k))
FACE = np.array([i for i in range(n) if vs[i] & {27, 44, 45, 46, 28}])
def chin(co):
    ey = co[FACE, 1].min()
    m = np.array([i for i in range(n) if 46 in vs[i] and abs(co[i, 0]) < 0.004 and co[i, 1] < -0.02])
    return int(m[np.argmin(co[m, 2])])
def head_h(co):
    return float(co[:, 2].max() - co[chin(co), 2])
s = head_h(hco) / head_h(bco)
def front_index(x, z):
    # the boy's front-most points near (x, z) in the front view
    d = np.hypot(bco[FACE, 0] - x, bco[FACE, 2] - z)
    near = FACE[d < max(0.004, d.min() + 0.002)]
    return int(near[np.argmin(bco[near, 1])])
BOY_EYE = np.array([0.035953, 1.033259])
_eh = json.load(open(os.path.join(RUN, 'rig-' + NAME, 'work', 'body.json')))['eyes']['L']['centre']
HER_EYE = np.array([_eh[0], _eh[2] + SOLE])
def carry(xz):
    """Eye-relative: across by the eyes' spacing, up and down by the heads' heights (the index mapping bent the
    brow's arch on her head, so this simpler rule is used)."""
    x, z = xz
    return [round(float(x * HER_EYE[0] / BOY_EYE[0]), 5), round(float(HER_EYE[1] + (z - BOY_EYE[1]) * s), 5)]
WS = os.path.join(RUN, 'face-' + NAME)
P = json.load(open(os.path.join(WS, 'scripts', 'params.json')))
B0 = json.load(open(os.path.join(RUN, 'ref', 'face-scripts', 'params.json')))
br = B0['brows']
for k in ('inner', 'peak', 'outer'):
    P['brows'][k] = carry(br[k])
    P['brows']['low'][k] = carry(br['low'][k])
for k in ('full_m', 'fade_m', 'pin_m'):
    P['brows'][k] = round(br[k] * s, 5)
eyeL = np.array(json.load(open(os.path.join(RUN, 'rig-' + NAME, 'work', 'body.json')))['eyes']['L']['centre']); eyeL[2] += SOLE
P['brows']['pivot'] = [0.0, round(float(eyeL[1] + 0.0483 * s), 5), round(float(eyeL[2] + (br['pivot'][2] - 1.033259) * s), 5)]
P['cheeks']['centre'] = carry(B0['cheeks']['centre'])
P['cheeks']['full_m'] = round(B0['cheeks']['full_m'] * s, 5); P['cheeks']['fade_m'] = round(B0['cheeks']['fade_m'] * s, 5)
P['chin']['z'] = round(float(hco[chin(hco), 2] + (B0['chin']['z'] - bco[chin(bco), 2]) * s), 5)
P['carried'] = {'head_scale_to_boy': round(s, 4), 'how': 'f02_params.py: eye-relative (across by the eyes spacing, up by the heads heights); the chin by the shared index'}
json.dump(P, open(os.path.join(WS, 'scripts', 'params.json'), 'w'), indent=1)
print(NAME, 's', round(s, 3), 'brows', P['brows']['inner'], P['brows']['peak'], 'chin', P['chin']['z'], 'cheek', P['cheeks']['centre'])
