"""Eye work on the digger: build it from the lane (EYE_GEO changed from the command line if asked), then render
named shots under Look C's light, each with the eyes and lids posed the way the game's face rig poses them.

blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 --python eye_iter.py -- OUT
    [--geo rest_cover=0.333,iris_deg=20] [--lite] [--shots lookc,front,side,eyeR-front,eyeR-front-shut,...]
    [--samples 64] [--scale 1] [--size 1100] [--snapshot] [--save-blend PATH] [--glint size=0.6,power=40,up=11]

A shot is CAMERA[-STATE...]:
  cameras  lookc (Look C's own camera, 1140 x 1100 x scale), lookcE (the same camera, only the two eyes, 6 times
           Look C's own pixels: 1980 x 960), front, side, back (the same lens and distance from the
           front, the digger's right and behind), over (from behind and above), top (from above),
           eyeR-front / eyeR-q / eyeR-side / eyeR-c and eyeL-... (one eye close up: along its bezel's axis, 40
           degrees and 75 degrees round to its outer side, and along Look C's own camera line; --size pixels square)
  states   shut, half (both eyes' lids), winkL, winkR (one eye shut), up, down, left, right (the eyes turned to
           their limits, lids following), b25 / b50 / b75 (a blink that far),
           yl18 / yr18 / pu8 / pd8 (the eyes turned that many degrees to the digger's left / right, up / down)
"""
import argparse
import json
import math
import os
import re
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))  # tools/art/gearling-crew/run/examples/digger
LANE = os.environ.get('DIGGER_LANE', os.path.dirname(os.path.dirname(os.path.dirname(HERE))))  # the kit
sys.path.insert(0, LANE)

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import digger  # noqa: E402

REF = os.environ.get('DIGGER_REF', HERE)  # the folder that holds Look C's camera.json


def parse():
    argv = sys.argv[sys.argv.index('--') + 1:]
    p = argparse.ArgumentParser()
    p.add_argument('out')
    p.add_argument('--geo', default='')
    p.add_argument('--lite', action='store_true')
    p.add_argument('--shots', default='lookc')
    p.add_argument('--samples', type=int, default=64)
    p.add_argument('--scale', type=int, default=1)
    p.add_argument('--size', type=int, default=1100)
    p.add_argument('--snapshot', action='store_true')
    p.add_argument('--save-blend', default='')
    p.add_argument('--glint', default='')
    return p.parse_args(argv)


# ---------------------------------------------------------------- poses, as page/lib/gearling.js makes them
def quat(axis, deg):
    a = np.asarray(axis, float)
    a = a / np.linalg.norm(a)
    h = math.radians(deg) / 2
    return [float(a[0] * math.sin(h)), float(a[1] * math.sin(h)), float(a[2] * math.sin(h)), math.cos(h)]


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz]


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3.0 - 2.0 * t)


def lid_rest(e, pitch):
    """The lids' turns about lid_axis (degrees; positive lowers an edge) that go with an eye pitched `pitch`
    degrees up, before any blink: (upper, lower). The same rule as page/lib/gearling.js (lidRest)."""
    if 'iris_gap_deg' not in e:                 # an older rig map: a fixed share of the pitch
        a = -e.get('lid_follow', 0.0) * pitch
        return a, a
    gap0 = e['iris_gap_deg']
    floor = min(gap0, -e['iris_cover_deg'])
    if pitch >= 0:
        gap = max(gap0 - (1.0 - e['upper_follow_up']) * pitch, floor)
    else:
        gap = gap0 + (floor - gap0) * smooth(-pitch / e['settle_deg'])
    return gap0 - pitch - gap, -e['lower_follow'] * pitch


def pose_of(eyes, blink=None, yaw=0.0, pitch=0.0):
    """The joints' turns for a blink amount per eye ({'L': 0..1, 'R': 0..1}) and a far look (degrees; yaw to the
    digger's left, pitch up: both eyes the same, as the game aims them at one far point), in the game file's axes."""
    p = {}
    for side, e in eyes.items():
        f, up = np.array(e['forward'], float), np.array(e['up'], float)
        left = np.cross(up, f)
        u = np.cross(f, left)
        if yaw or pitch:
            p[e['joint']] = {'rotation': qmul(quat(u, yaw), quat(left, -pitch))}
        s = -1.0 if float(np.dot(np.array(e['lid_axis'], float), left)) < 0 else 1.0
        rest = lid_rest(e, pitch)
        b = (blink or {}).get(side, 0.0)
        for key, shut, a in (('upper_lid', e['upper_shut_deg'], rest[0] * s), ('lower_lid', e['lower_shut_deg'], rest[1] * s)):
            ang = a + b * (shut - a)
            if abs(ang) > 1e-9:
                p[e[key]] = {'rotation': quat(e['lid_axis'], ang)}
    return p


def state_pose(eyes, states):
    blink, yaw, pitch = {'L': 0.0, 'R': 0.0}, 0.0, 0.0
    e = eyes['R']
    for s in states:
        if s == 'shut':
            blink = {'L': 1.0, 'R': 1.0}
        elif s == 'half':
            blink = {'L': 0.5, 'R': 0.5}
        elif re.fullmatch(r'b[0-9]+', s):
            blink = {'L': int(s[1:]) / 100.0, 'R': int(s[1:]) / 100.0}
        elif s in ('winkL', 'winkR'):
            blink[s[-1]] = 1.0
        elif s == 'up':
            pitch = e['max_pitch_deg']
        elif s == 'down':
            pitch = -e['max_pitch_deg']
        elif s == 'left':
            yaw = e['max_yaw_deg']
        elif s == 'right':
            yaw = -e['max_yaw_deg']
        elif re.fullmatch(r'(yl|yr|pu|pd)[0-9]+', s):
            v = float(s[2:])
            if s[0] == 'y':
                yaw = v if s[1] == 'l' else -v
            else:
                pitch = v if s[1] == 'u' else -v
        else:
            raise SystemExit('no state called %r' % s)
    return pose_of(eyes, blink, yaw, pitch)


# ---------------------------------------------------------------- the snapshot the lid measures read
def snapshot(objs, path, eyes, g):
    verts, faces, ids, names, info = [], [], [], [], {}
    off = 0
    for ob in sorted(objs, key=lambda o: o.name):
        if ob.type != 'MESH':
            continue
        name = re.sub(r'^stage-(?:g?[0-9]+-)?', '', ob.name)
        me = ob.data
        v = np.empty((len(me.vertices), 3), np.float32)
        me.vertices.foreach_get('co', v.ravel())
        m = np.asarray(ob.matrix_world, dtype=np.float32)
        v = v @ m[:3, :3].T + m[:3, 3]
        me.calc_loop_triangles()
        f = np.empty((len(me.loop_triangles), 3), np.int32)
        me.loop_triangles.foreach_get('vertices', f.ravel())
        if name == 'cornea-r':
            info['eye_forward_r'] = -m[:3, 1] / np.linalg.norm(m[:3, 1])
            info['eye_up_r'] = m[:3, 2] / np.linalg.norm(m[:3, 2])
            info['eye_radius_r'] = float(np.linalg.norm(v - m[:3, 3], axis=1).max())
        if name == 'eye-rim-r':
            info['eye_center_r'] = m[:3, 3].copy()
            info['eye_axis_r'] = m[:3, 0] / np.linalg.norm(m[:3, 0])
            info['lid_matrix_r'] = m.copy()
        verts.append(v)
        faces.append(f + off)
        ids.append(np.full(len(v), len(names), np.uint16))
        names.append(name)
        off += len(v)
    e = eyes['R']
    np.savez_compressed(path, vertices=np.concatenate(verts), faces=np.concatenate(faces),
                        objects=np.concatenate(ids), names=names, upper_shut_deg=e['upper_shut_deg'],
                        lower_shut_deg=e['lower_shut_deg'], iris_deg=g['iris_deg'], open_r=g['open_r'],
                        h_lip=g['h_lip'], **info)
    return names


# ---------------------------------------------------------------- Look C's light and cameras
def softbox(sc, name, xyz, size, power, color):
    lt = bpy.data.lights.new(name, 'AREA')
    lt.shape, lt.size, lt.energy, lt.color = 'DISK', size, power, color
    ob = bpy.data.objects.new(name, lt)
    sc.collection.objects.link(ob)
    ob.location = xyz
    ob.rotation_euler = (Vector((0, -.08, .27)) - ob.location).to_track_quat('-Z', 'Y').to_euler()
    return ob


# The eyes' glass takes one small round light of its own and none of the three soft ones: one wet glint near the
# top of the pupil, as Look C paints it, where the three broad lights each left a wide milky patch. size: the
# light's disc (m) at `far` metres (0.6 at 2 m draws a glint about a sixth of the iris across); up: how far above
# the eye's own line of sight the glint sits on the ball, in degrees, seen from Look C's camera.
GLINT = dict(size=0.6, power=40.0, up=11.0, far=2.0)


class Studio:
    """Look C's solved camera and the metrology studio's three soft lights (the earlier job's iter.py)."""

    def __init__(self, crew, samples, glint=None):
        self.cam_j = json.load(open(os.path.join(REF, 'camera.json')))
        sc = self.sc = bpy.context.scene
        crew._studio(samples, (1140, 1100))
        crew._floor.hide_render = True
        crew._sun.hide_render = True
        world = bpy.data.worlds.new('matched-studio')
        world.use_nodes = True
        bg = world.node_tree.nodes.get('Background')
        bg.inputs['Color'].default_value = (.73, .77, .82, 1)
        bg.inputs['Strength'].default_value = .39
        sc.world = world
        soft = [softbox(sc, 'High broad window', (-.95, -.78, 1.55), 1.15, 68, (1, .955, .90)),
                softbox(sc, 'Front fill card', (.85, -1.0, .89), 1.0, 29, (.88, .93, 1)),
                softbox(sc, 'Rear rim card', (.50, .75, 1.04), .78, 46, (1, .94, .84))]
        self.glint = dict(GLINT, **(glint or {}))
        self.glint_ob = softbox(sc, 'Eye glint', (0, -2, .3), self.glint['size'], self.glint['power'], (1, .98, .95))
        self.skip_glass = bpy.data.collections.new('soft-lights-skip')
        self.only_glass = bpy.data.collections.new('eye-glint-lights')
        for ob in soft:
            ob.light_linking.receiver_collection = self.skip_glass
        self.glint_ob.light_linking.receiver_collection = self.only_glass
        sc.render.engine = 'CYCLES'
        digger.use_gpu(sc)
        sc.cycles.samples = samples
        sc.cycles.use_denoising = True
        sc.cycles.transparent_max_bounces = 8
        sc.render.film_transparent = True
        sc.render.resolution_percentage = 100
        sc.render.image_settings.file_format = 'PNG'
        sc.render.image_settings.color_mode = 'RGBA'
        sc.render.image_settings.color_depth = '8'
        sc.view_settings.view_transform = 'Khronos PBR Neutral'
        sc.view_settings.look = 'None'
        sc.view_settings.exposure = 0
        sc.view_settings.gamma = 1
        cd = self.cd = bpy.data.cameras.new('shot-cam')
        cd.type, cd.sensor_fit = 'PERSP', 'HORIZONTAL'
        cd.clip_start, cd.clip_end = .01, 10
        self.cam = bpy.data.objects.new('shot-cam', cd)
        sc.collection.objects.link(self.cam)
        sc.camera = self.cam
        m = Matrix(self.cam_j['cam_to_world'])
        self.dist = self.cam_j['distance_m']
        self.target = m.translation - m.col[2].xyz * self.dist
        self.elev = math.radians(self.cam_j['elevation_deg'])

    def glass(self, glass, eyes):
        """Call after each crew.stage(): hand the staged corneas to the glint light and take them off the soft
        ones, and put the glint light where Look C's camera sees its reflection `up` degrees above the pupil's
        middle."""
        for coll, state in ((self.skip_glass, 'EXCLUDE'), (self.only_glass, 'INCLUDE')):
            for ob in list(coll.objects):
                coll.objects.unlink(ob)
            for ob in glass:
                coll.objects.link(ob)
            for co in coll.collection_objects:
                co.light_linking.link_state = state
        if not glass:
            return
        mid = sum((ob.matrix_world.translation for ob in glass), Vector()) / len(glass)
        f, u = eyes['R']['forward'], eyes['R']['up']                # game axes: x, up, front
        g, up = Vector((f[0], -f[2], f[1])), Vector((u[0], -u[2], u[1]))
        a = math.radians(self.glint['up'])
        n = (g * math.cos(a) + up * math.sin(a)).normalized()
        v = (Matrix(self.cam_j['cam_to_world']).translation - mid).normalized()
        to_light = (2.0 * n.dot(v) * n - v).normalized()
        self.glint_ob.location = mid + to_light * self.glint['far']
        self.glint_ob.rotation_euler = (-to_light).to_track_quat('-Z', 'Y').to_euler()

    def body(self, yaw_deg, scale, elev_deg=None):
        """Look C's lens, distance and height from another side (0: the front; 90: the digger's right; 180: behind),
        or from elev_deg above the floor."""
        sc, cd = self.sc, self.cd
        cd.lens = self.cam_j['lens_mm']
        cd.sensor_width = self.cam_j['sensor_width_mm'] * 1140 / 900
        sc.render.resolution_x, sc.render.resolution_y = 1140 * scale, 1100 * scale
        sc.render.use_border = sc.render.use_crop_to_border = False
        if yaw_deg is None:
            self.cam.matrix_world = Matrix(self.cam_j['cam_to_world'])
            return
        y = math.radians(yaw_deg)
        el = self.elev if elev_deg is None else math.radians(elev_deg)
        d = Vector((-math.sin(y) * math.cos(el), -math.cos(y) * math.cos(el), math.sin(el)))
        self.cam.matrix_world = Matrix.LocRotScale(self.target + d * self.dist, (-d).to_track_quat('-Z', 'Y'), None)

    # Look C's own picture of the digger is 900 x 800 in the middle of the 1140 x 1100 frame; its eyes are here
    EYES_BOX = (300, 330, 630, 490)       # left, top, right, bottom in Look C's pixels

    def lookc_eyes(self, scale):
        """Look C's camera, only the part of the frame with the two eyes, `scale` times Look C's own pixels."""
        self.body(None, scale)
        sc = self.sc
        x0, y0, x1, y1 = self.EYES_BOX
        sc.render.use_border = sc.render.use_crop_to_border = True
        sc.render.border_min_x, sc.render.border_max_x = (x0 + 120) / 1140, (x1 + 120) / 1140
        sc.render.border_min_y, sc.render.border_max_y = 1 - (y1 + 150) / 1100, 1 - (y0 + 150) / 1100

    def eye(self, rim, round_deg, size, radius=0.047):
        """Close on one eye: `rim` is its bezel's staged object (x side, -y out, z up); the camera goes round_deg
        round the eye's own up axis toward its outer side."""
        sc, cd = self.sc, self.cd
        sc.render.use_border = sc.render.use_crop_to_border = False
        m = rim.matrix_world
        c, out, up = m.translation.copy(), -m.col[1].xyz.normalized(), m.col[2].xyz.normalized()
        outer = 1.0 if c.x > 0 else -1.0
        side = out.cross(up).normalized()
        if side.x * outer < 0:
            side = -side
        if round_deg is None:                    # along Look C's own camera line
            d = (Matrix(self.cam_j['cam_to_world']).translation - c).normalized()
        else:
            a = math.radians(round_deg)
            d = (out * math.cos(a) + side * math.sin(a)).normalized()
        cd.lens, cd.sensor_width = 100.0, 36.0
        sc.render.resolution_x = sc.render.resolution_y = size
        dist = radius / math.sin(math.atan(18.0 / 100.0))
        aim = c + out * 0.030
        self.cam.matrix_world = Matrix.LocRotScale(aim + d * dist, (-d).to_track_quat('-Z', 'Y'), None)

    def render(self, path):
        self.sc.render.filepath = path
        bpy.ops.render.render(write_still=True)


def main():
    a = parse()
    os.makedirs(a.out, exist_ok=True)
    t0 = time.time()
    for kv in [s for s in a.geo.split(',') if s]:
        k, v = kv.split('=')
        digger.EYE_GEO[k] = None if v == 'None' else float(v)
    g = digger.CP.bezel_geometry(digger.EYE_GEO)
    print('GEO upper_open %.3f lower_open %.3f upper_shut %.3f lower_shut %.3f seam %s cover %.4f (upper %.4f lower %.4f)'
          % (g['upper_open'], g['lower_open'], g['upper_shut'], g['lower_shut'], g['seam_deg'], *g['cover']), flush=True)
    crew = digger.build(lite=a.lite)
    print('BUILD %.1fs triangles %d' % (time.time() - t0, crew.triangles()), flush=True)
    eyes = crew.data.get('eyes')
    json.dump({'eyes': eyes, 'geo': {k: v for k, v in g.items()}}, open(os.path.join(a.out, 'rig-eyes.json'), 'w'),
              indent=1, default=list)
    studio = None
    staged_for = None
    for shot in [s for s in a.shots.split(',') if s]:
        t1 = time.time()
        bits = shot.split('-')
        cam, states = bits[0], bits[1:]
        if cam.startswith('eye'):
            cam, states = bits[0] + '-' + bits[1], bits[2:]
        key = tuple(states)
        fresh = key != staged_for
        if fresh:
            objs = crew.stage(state_pose(eyes, states), 0.0)
            staged_for = key
        if studio is None:
            studio = Studio(crew, a.samples, {k: float(v) for k, v in (kv.split('=') for kv in a.glint.split(',') if kv)})
            fresh = True
        if fresh:
            studio.glass(crew.glass_objs, eyes)
        if cam == 'lookc':
            studio.body(None, a.scale)
        elif cam == 'lookcE':
            studio.lookc_eyes(6)
        elif cam in ('front', 'side', 'back', 'over', 'top'):
            studio.body(*{'front': (0.0,), 'side': (90.0,), 'back': (180.0,), 'over': (155.0, 45.0),
                          'top': (10.0, 78.0)}[cam][:1], a.scale,
                        *{'over': (45.0,), 'top': (78.0,)}.get(cam, ()))
        else:
            m = re.fullmatch(r'eye([LR])-(front|q|side|c)', cam)
            if not m:
                raise SystemExit('no camera called %r' % cam)
            rim = next(o for o in objs if re.sub(r'^stage-(?:[0-9]+-)?', '', o.name) == 'eye-rim-' + m.group(1).lower())
            studio.eye(rim, {'front': 0.0, 'q': 40.0, 'side': 75.0, 'c': None}[m.group(2)], a.size)
        studio.render(os.path.join(a.out, shot + '.png'))
        print('SHOT %s %.1fs' % (shot, time.time() - t1), flush=True)
    if a.snapshot:
        objs = crew.stage(None, 0.0) + crew.glass_objs
        names = snapshot(objs, os.path.join(a.out, 'snapshot.npz'), eyes, g)
        print('SNAPSHOT', len(names), 'meshes', flush=True)
    if a.save_blend:
        bpy.ops.wm.save_as_mainfile(filepath=a.save_blend, compress=True)
    print('DONE %.1fs' % (time.time() - t0), flush=True)


main()
