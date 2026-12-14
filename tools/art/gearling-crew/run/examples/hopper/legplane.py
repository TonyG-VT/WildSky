"""Leg-plane coordinates (radial, height) of picture points on the hopper's two side legs (3x close-up pixels:
crop x = 130 + X/3, y = 380 + Y/3), and where leg-plane points draw."""
import json, sys, math
from pathlib import Path
import numpy as np
from scipy.optimize import least_squares
cam = json.load(open(Path(__file__).with_name('camera.json')))
M = np.array(cam['pixel_projection'])
STANCE = (0.1685, 0.1518)
LEG_R = math.hypot(*STANCE)
LEGS = {'fl': (1.0, -1.0), 'fr': (-1.0, -1.0), 'rl': (1.0, 1.0), 'rr': (-1.0, 1.0)}
def px(p):
    q = M @ np.r_[np.asarray(p, float), 1.0]
    return q[:2] / q[2]
def out(leg):
    sx, sy = LEGS[leg]
    return np.array([sx * STANCE[0], sy * STANCE[1], 0.0]) / LEG_R
def across(leg):
    o = out(leg)
    return np.array([-o[1], o[0], 0.0])
def p3(leg, r, z, x=0.0):
    return out(leg) * r + np.array([0, 0, z]) + across(leg) * x
def solve(leg, pix3):
    pix = (130 + pix3[0] / 3.0, 380 + pix3[1] / 3.0)
    v = least_squares(lambda v: px(p3(leg, v[0], v[1])) - pix, [0.15, 0.1]).x
    return v
if __name__ == '__main__':
    pts = {
        'lug': ((660, 80), (1160, 88)), 'hip': ((715, 265), (1105, 270)), 'elbow': ((610, 335), (1207, 345)),
        'knee': ((420, 140), (1405, 150)), 'stud': ((478, 198), (1345, 210)), 'spring top': ((465, 232), (1362, 245)),
        'spring low': ((388, 402), (1445, 400)), 'sleeve end': ((322, 372), (1500, 395)),
        'ankle': ((268, 540), (1565, 565)), 'rod foot': ((335, 508), (1495, 520)),
        'stay in': ((680, 237), (1150, 240)), 'stay mid': ((580, 185), (1250, 185)), 'pad top': ((277, 575), (1565, 595)),
    }
    for name, (a, b) in pts.items():
        l, r = solve('rr', a), solve('fl', b)
        print('%-11s rr (%.4f, %.4f)  fl (%.4f, %.4f)  mean (%.4f, %.4f)' % (name, l[0], l[1], r[0], r[1], (l[0] + r[0]) / 2, (l[1] + r[1]) / 2))
    for leg in LEGS:
        print(leg, 'pad centre draws at', px(p3(leg, LEG_R, 0.0)).round(1), ' 10 mm across draws as', (px(p3(leg, LEG_R, 0.1, 0.01)) - px(p3(leg, LEG_R, 0.1))).round(2), ' 10 mm radial as', (px(p3(leg, LEG_R + 0.01, 0.1)) - px(p3(leg, LEG_R, 0.1))).round(2))
