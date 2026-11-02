"""Shared helpers for the trellis-climb motion proof (tools/anim/*.py).

Every script here runs inside Blender 5.2 with the studio's settings (Auto-Rig Pro enabled):
  BLENDER_USER_RESOURCES=~/Code/nerdy-games/.blender-studio/5.2 Blender -b --python-exit-code 1 \
      --python tools/anim/SCRIPT.py -- ARGS
Paths are relative to the repo root (this file's grandparent folder). Inputs are read from local/inputs/
and never written; everything made goes to local/out/.
"""
import json
import math
import os
import sys
import time

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
IN = os.path.join(ROOT, "local", "inputs")
OUT = os.path.join(ROOT, "local", "out")
MOCAP = os.path.join(IN, "mocaponline", "FBX_Ladder_Pro")
SKYWRIGHT_GLB = os.path.join(IN, "characters", "skywright.glb")
TOOLS_ART = os.path.join(IN, "tools-art")
FFMPEG = "/opt/homebrew/bin/ffmpeg"

sys.dont_write_bytecode = True


def args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def out(*parts):
    p = os.path.join(OUT, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


class Log:
    """Prints and keeps every line, so each script leaves its own log file in local/out/logs/."""

    def __init__(self, name):
        self.path = out("logs", name + ".log")
        self.t0 = time.time()
        self.f = open(self.path, "w")
        self("start", time.strftime("%Y-%m-%d %H:%M:%S"), "blender", bpy.app.version_string)

    def __call__(self, *a):
        s = " ".join(str(x) for x in a)
        print(s if len(s) < 400 else s[:400] + " ...", flush=True)   # the full line is in the log file
        self.f.write(s + "\n")
        self.f.flush()

    def done(self):
        self("done in", round(time.time() - self.t0, 1), "s")
        self.f.close()


def write_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        json.dump(data, f, indent=1, default=_json_default)


def _json_default(o):
    if isinstance(o, Vector):
        return [round(v, 5) for v in o]
    if isinstance(o, Matrix):
        return [[round(v, 6) for v in row] for row in o]
    raise TypeError(type(o))


def r(v, n=4):
    if hasattr(v, "__len__") and not isinstance(v, str):
        return [round(float(x), n) for x in v]
    return round(float(v), n)


def empty_scene(fps=30):
    bpy.ops.wm.read_homefile(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = fps
    sc.render.fps_base = 1.0
    return sc


def import_fbx(path):
    """Imports an FBX; returns (armature or None, meshes, action or None)."""
    before = set(bpy.data.objects)
    acts = set(bpy.data.actions)
    bpy.ops.import_scene.fbx(filepath=path, use_anim=True, ignore_leaf_bones=False,
                             automatic_bone_orientation=False)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in new if o.type == "ARMATURE"), None)
    meshes = [o for o in new if o.type == "MESH"]
    act = None
    if arm and arm.animation_data and arm.animation_data.action:
        act = arm.animation_data.action
    else:
        newacts = [a for a in bpy.data.actions if a not in acts]
        act = newacts[0] if newacts else None
    return arm, meshes, act


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


def islands(me):
    """Connected vertex groups of a mesh (union-find over edges)."""
    n = len(me.vertices)
    par = list(range(n))

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for e in me.edges:
        a, b = find(e.vertices[0]), find(e.vertices[1])
        if a != b:
            par[a] = b
    groups = {}
    for i in range(n):
        groups.setdefault(find(i), []).append(i)
    return list(groups.values())


def world_verts(obj, depsgraph=None):
    """World positions of an object's evaluated (deformed) vertices."""
    deps = depsgraph or bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(deps)
    me = ev.to_mesh()
    mw = ev.matrix_world
    pts = [mw @ v.co for v in me.vertices]
    ev.to_mesh_clear()
    return pts


def view3d_override():
    """A 3D-view context for Auto-Rig Pro operators in background mode (tested 2026-11-01)."""
    scr = bpy.data.screens.get("Layout") or bpy.data.screens[0]
    area = next(a for a in scr.areas if a.type == "VIEW_3D")
    region = next(rg for rg in area.regions if rg.type == "WINDOW")
    return dict(screen=scr, area=area, region=region, space_data=area.spaces.active)


def smooth(vals, passes=1):
    v = list(vals)
    for _ in range(passes):
        v = [v[0]] + [(v[i - 1] + 2 * v[i] + v[i + 1]) / 4 for i in range(1, len(v) - 1)] + [v[-1]]
    return v


def runs(flags, min_len=1):
    """(start, end) index pairs (inclusive) of True runs at least min_len long."""
    out_, s = [], None
    for i, f in enumerate(list(flags) + [False]):
        if f and s is None:
            s = i
        elif not f and s is not None:
            if i - s >= min_len:
                out_.append((s, i - 1))
            s = None
    return out_


def seg_dist(p, a, b):
    """Distance from point p to segment ab, and the parameter t of the closest point."""
    ab = b - a
    L2 = ab.length_squared
    t = 0.0 if L2 < 1e-12 else max(0.0, min(1.0, (p - a).dot(ab) / L2))
    return (p - (a + ab * t)).length, t


def deg(x):
    return math.degrees(x)
