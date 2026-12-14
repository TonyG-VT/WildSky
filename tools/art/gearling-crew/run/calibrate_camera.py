"""The camera a design picture was drawn from, fitted from three points of the model that the picture shows.

~/.local/opt/coacd-1.0.14/bin/python -I calibrate_camera.py LANDMARKS.json CAMERA.json

A painting has no true camera, so this fits one that the model can be photographed from to lie over the picture: the
digger's (run/examples/digger/landmarks.json gives run/examples/digger/camera.json, number for number). film_view.mjs
turns CAMERA.json into the test page's view; shoot.zsh and the films use it.

LANDMARKS.json:
  width, height   the design picture's size in pixels (the crop the body is measured in)
  points_px       [A, B, C]: three points at ONE height on the body, as pixels from the picture's upper left.
                  A to B runs along the body's length toward its front, B to C across its width (the digger: the axle
                  buttons of the near rear, near front and far front wheels).
  points_m        the same three points on the model, in Blender's world (metres; -Y is the front, +Z up)
  equal_heights_px  [at B, at A]: how tall one thing of the same real size draws at B and at A (the digger: the near
                  track's end, 140 and 126 px). The nearer one draws bigger, and that sets the distance.

How it works. The two ground lines' slopes in the picture give the direction (how far round from the front, how far
above). The size ratio of the two equal things, a known distance apart, gives the camera's distance. The lens and the
framing are then fitted to the three points by least squares; the picture's middle is the lens's middle.

As written it fits a picture that shows the body's front and its own right side (Blender -X), from above: the digger's
view. Any other view (the other side, from behind, from below) is not proven: check the sign of each angle on a
picture before trusting it. All coordinates are Blender X, Y, Z in metres.
"""
import json
import sys
from pathlib import Path

import numpy as np
from scipy.optimize import least_squares

marks = json.loads(Path(sys.argv[1]).read_text())
W, H = marks['width'], marks['height']
reference = np.array(marks['points_px'], float)
world = np.array(marks['points_m'], float)
(ax, ay), (bx, by), (cx, cy) = marks['points_px']
along = (by - ay) / (bx - ax)
across = (by - cy) / (cx - bx)
# Ground axes run toward the viewer (along) or away (across); their slopes give the point of view.
pitch = np.arcsin(np.sqrt(along * across))
yaw = np.arctan(np.sqrt(across / along))
# Two things of one real size draw at different heights at B and at A. Their separation along the view direction is
# the A-to-B interval projected on it; this sets the viewing distance.
at_b, at_a = marks['equal_heights_px']
depth_step = abs(world[0][1] - world[1][1]) * np.cos(yaw) * np.cos(pitch)
distance_near = depth_step / (at_b / at_a - 1)
distance = distance_near + .5 * depth_step
# Origin-to-camera direction. The orthogonal frame has +X image-right and +Y image-up.
back = np.array([-np.sin(yaw) * np.cos(pitch), -np.cos(yaw) * np.cos(pitch), np.sin(pitch)])
right = np.array([np.cos(yaw), -np.sin(yaw), 0])
up = np.cross(back, right)
center = world.mean(0)


def matrix(params):
    """The lens and the framing only; the optical centre is fixed at the picture's middle."""
    focal, x, y = params
    aim = center + right * x + up * y
    pos = aim + back * distance
    physical = np.column_stack([right, up, back, pos])
    physical = np.vstack([physical, [0, 0, 0, 1]])
    view = np.linalg.inv(physical)
    uvw = np.array([[focal, 0, -W * .5, 0], [0, -focal, -H * .5, 0], [0, 0, -1, 0]]) @ view
    return aim, pos, physical, uvw


def model(params):
    uvw = matrix(params)[-1]
    p = np.c_[world, np.ones(len(world))] @ uvw.T
    return p[:, :2] / p[:, 2:3]


params = least_squares(lambda p: (model(p) - reference).ravel(), [1800, .07, .16]).x
aim, position, mat, uvw = matrix(params)
data = dict(width=W, height=H, coord_system='Blender world metres, pixels from upper left',
            yaw_deg_from_front_toward_negative_x=np.degrees(yaw), elevation_deg=np.degrees(pitch), distance_m=distance,
            focal_px=params[0], sensor_width_mm=36, lens_mm=params[0] * 36 / W, cam_to_world=mat.tolist(),
            pixel_projection=uvw.tolist(), position=position.tolist(), target=aim.tolist(),
            reference_px=reference.tolist(), fit_px=model(params).tolist(),
            prior_note='A painting, not a photograph. Angles from two ground directions, distance from the size ratio of '
                       'two equal things, one scale and framing from the three points. No mask fitting, per-image '
                       'scaling or mirroring.')
Path(sys.argv[2]).write_text(json.dumps(data, indent=2) + '\n')
print(json.dumps({k: v for k, v in data.items() if k not in ('cam_to_world', 'pixel_projection')}, indent=1))
print('worst point misfit, px:', round(float(np.abs(model(params) - reference).max()), 3))
