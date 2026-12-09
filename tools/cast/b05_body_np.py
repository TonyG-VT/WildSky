"""b05_body_np.py: write a rig WS's work/body.npz and work/body.json (the layout char-proof's r00_dump_body.py writes)
straight from a body's points on the template topology, for r10_skeleton.py.
  python -I b05_body_np.py RUN WS SOURCE.npz
SOURCE.npz holds co (n,3) in the .blend's axes (faces -Y, left +X, up +Z, metres) and eye_L_centre, eye_R_centre,
eye_radius (or the template's eye_L_centre / eye_L_radius)."""
import json, os, sys
import numpy as np
RUN, WS, SRC = sys.argv[1:4]
tpl = np.load(os.path.join(RUN, 'work', 'tpl_f.npz'))
s = np.load(SRC)
co = s['co']; quads = tpl['quads']; fs = tpl['facesets']
n = len(co)
vsets = [set() for _ in range(n)]
for f, k in zip(quads, fs):
    for v in f:
        vsets[v].add(int(k))
def g(pred):
    return np.array([1.0 if pred(i) else 0.0 for i in range(n)])
side = lambda i, S: (co[i, 0] > 0) if S == 'L' else (co[i, 0] < 0)
groups = {'mouth_bag': g(lambda i: bool(vsets[i] & {47, 48, 49})),
          'lip_upper_edge': g(lambda i: 44 in vsets[i] and 47 in vsets[i]),
          'lip_lower_edge': g(lambda i: 46 in vsets[i] and 48 in vsets[i]),
          'ears': g(lambda i: 29 in vsets[i])}
for S in 'LR':
    groups['lid_edge.' + S] = g(lambda i: 28 in vsets[i] and 37 in vsets[i] and side(i, S))
    groups['lids.' + S] = g(lambda i: 28 in vsets[i] and side(i, S))
    groups['eye_socket.' + S] = g(lambda i: vsets[i] == {37} and side(i, S))
mat_idx = np.zeros(len(quads), int); mat_idx[np.isin(fs, [47, 48, 49])] = 1; mat_idx[fs == 37] = 2
os.makedirs(os.path.join(WS, 'work'), exist_ok=True)
np.savez_compressed(os.path.join(WS, 'work', 'body.npz'), co=co, quads=quads, facesets=fs, mat_idx=mat_idx,
                    **{'g_' + k: v for k, v in groups.items()})
def eye(S):
    c = s['eye_%s_centre' % S] if 'eye_%s_centre' % S in s.files else s['eye_centre_' + S]
    r = s['eye_%s_radius' % S] if 'eye_%s_radius' % S in s.files else s['eye_radius']
    return {'centre': [float(v) for v in np.ravel(c)], 'radius': float(np.ravel(r)[0])}
info = {'points': n, 'faces': len(quads), 'groups': {k: int(v.sum()) for k, v in groups.items()},
        'materials': ['skin', 'mouth_inside', 'eye_socket'], 'eyes': {'L': eye('L'), 'R': eye('R')},
        'height': float(np.ptp(co[:, 2])), 'zmin': float(co[:, 2].min())}
json.dump(info, open(os.path.join(WS, 'work', 'body.json'), 'w'), indent=1)
print('body.npz', n, 'height', round(info['height'], 4))
