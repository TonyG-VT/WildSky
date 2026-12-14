"""The hopper's design camera, fitted to its four footpads with the picture's own perspective.

~/.local/opt/coacd-1.0.14/bin/python -I fit_camera4.py LANDMARKS4.json CAMERA.json

run/calibrate_camera.py reads the two angles from the slopes of two floor lines as if the picture had no
perspective. On the hopper (pads 0.3 m apart, the near one a third of a metre nearer than the far one) that put the
camera 5 degrees too high: its three points missed by 14.4 px and the fourth pad by 26 px. This fits the same kind
of camera (the picture's middle is the lens's middle, no roll) to all four pads at once, with the perspective in:
the angles, the distance (from the four pads' drawn widths), the framing, and the stance. The lens follows from the
scale: SCALE metres per pixel at the body's middle. It writes CAMERA.json with calibrate_camera.py's own keys, so
film_view.mjs, shoot.zsh and the films read it unchanged.

LANDMARKS4.json: width, height; pads_px [A, B, C, D] (the pads' top-face centres: its own right rear, right front,
left front, left rear); pad_widths_px (the same order); pad_top_m (their height); scale_m_per_px; middle_m.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

marks = json.loads(Path(sys.argv[1]).read_text())
W, H = marks['width'], marks['height']
PX = np.array(marks['pads_px'], float)
WID = np.array(marks['pad_widths_px'], float)
Z, SCALE = marks['pad_top_m'], marks['scale_m_per_px']
MIDDLE = np.array(marks['middle_m'], float)


def pads(a, b):
    return np.array([(-a, b, Z), (-a, -b, Z), (a, -b, Z), (a, b, Z)])


def camera(p):
    yaw, pitch, distance, x, y, a, b = p[:7]
    back = np.array([-np.sin(yaw) * np.cos(pitch), -np.cos(yaw) * np.cos(pitch), np.sin(pitch)])
    right = np.array([np.cos(yaw), -np.sin(yaw), 0])
    up = np.cross(back, right)
    world = pads(a, b)
    aim = world.mean(0) + right * x + up * y
    pos = aim + back * distance
    focal = float((pos - MIDDLE) @ back) / SCALE          # the scale holds at the body's middle
    physical = np.vstack([np.column_stack([right, up, back, pos]), [0, 0, 0, 1]])
    uvw = np.array([[focal, 0, -W * .5, 0], [0, -focal, -H * .5, 0], [0, 0, -1, 0]]) @ np.linalg.inv(physical)
    return world, aim, pos, back, focal, physical, uvw


def draw(p):
    world, aim, pos, back, focal, physical, uvw = camera(p)
    q = np.c_[world, np.ones(4)] @ uvw.T
    depth = (pos - world) @ back
    return q[:, :2] / q[:, 2:3], 2 * p[7] * focal / depth


def resid(p):
    px, wid = draw(p)
    return np.r_[(px - PX).ravel(), wid - WID]


start = [np.radians(38), np.radians(14), 2.4, 0.0, 0.2, 0.16, 0.15, 0.033]
p = least_squares(resid, start).x
world, aim, pos, back, focal, physical, uvw = camera(p)
px, wid = draw(p)
data = dict(width=W, height=H, coord_system='Blender world metres, pixels from upper left',
            yaw_deg_from_front_toward_negative_x=np.degrees(p[0]), elevation_deg=np.degrees(p[1]), distance_m=p[2],
            focal_px=focal, sensor_width_mm=36, lens_mm=focal * 36 / W, cam_to_world=physical.tolist(),
            pixel_projection=uvw.tolist(), position=pos.tolist(), target=aim.tolist(),
            reference_px=PX.tolist(), fit_px=px.tolist(),
            stance_m=dict(half_width=p[5], half_length=p[6], pad_radius=p[7]),
            pad_widths_px=dict(drawn=WID.tolist(), fit=wid.tolist()),
            prior_note='A painting, not a photograph. One camera with no roll and the lens\'s middle at the picture\'s '
                       'middle, fitted to the four pads\' centres and widths with the perspective in; the lens from '
                       'the scale at the body\'s middle. No mask fitting, per-image scaling or mirroring.')
Path(sys.argv[2]).write_text(json.dumps(data, indent=2) + '\n')
print(json.dumps({k: v for k, v in data.items() if k not in ('cam_to_world', 'pixel_projection')}, indent=1))
print('worst pad misfit, px:', round(float(np.abs(px - PX).max()), 3),
      ' worst width misfit, px:', round(float(np.abs(wid - WID).max()), 3))
