"""Shared helpers for the climb tools (tools/anim/*.py).

Every script here runs inside Blender 5.2 with the studio's settings (Auto-Rig Pro enabled):
  BLENDER_USER_RESOURCES=~/Code/nerdy-games/.blender-studio/5.2 Blender -b --python-exit-code 1 \
      --python tools/anim/SCRIPT.py -- --character local/inputs/characters/NAME.glb [--out DIR] [ARGS]
Paths are relative to the repo root (this file's grandparent folder). Inputs are read from local/inputs/ and never
written. Each character's run writes into its own folder, local/out/<character>/ (or --out), so one character's
run never reads what another's left behind. The source's and the trellis's numbers come from the spec files in
tools/anim/sources/ and tools/anim/specs/; the character's from its own file.
"""
import json
import math
import os
import struct
import sys
import time

import bpy
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.dirname(os.path.abspath(__file__))
IN = os.path.join(ROOT, "local", "inputs")
OUT_ROOT = os.path.join(ROOT, "local", "out")
SPECS = os.path.join(HERE, "specs")
SOURCES = os.path.join(HERE, "sources")
FFMPEG = "/opt/homebrew/bin/ffmpeg"
OUT = OUT_ROOT            # set by setup() to the character's folder
CHAR = None               # the character's GLB (setup())
CHAR_NAME = None

sys.dont_write_bytecode = True


def args():
    return sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def opt(name, default=None):
    a = args()
    return a[a.index(name) + 1] if name in a and a.index(name) + 1 < len(a) else default


def flag(name):
    return name in args()


def setup(need_character=True):
    """Reads --character (a GLB) and --out; the run's outputs go to --out or local/out/<character file's stem>/."""
    global OUT, CHAR, CHAR_NAME
    c = opt("--character")
    if c is None and need_character:
        raise SystemExit("--character path/to/character.glb is required")
    if c is not None:
        CHAR = c if os.path.isabs(c) else os.path.join(ROOT, c)
        if not os.path.exists(CHAR):
            raise SystemExit("no such character file: %s" % CHAR)
        CHAR_NAME = os.path.splitext(os.path.basename(CHAR))[0]
    o = opt("--out")
    if o is not None:
        OUT = o if os.path.isabs(o) else os.path.join(ROOT, o)
    elif CHAR_NAME:
        OUT = os.path.join(OUT_ROOT, CHAR_NAME)
    os.makedirs(OUT, exist_ok=True)
    return OUT


def out(*parts):
    p = os.path.join(OUT, *parts)
    os.makedirs(os.path.dirname(p) if parts else p, exist_ok=True)
    return p


def out_root(*parts):
    """local/out/ itself (the usual names the lead checks, and the referee's own outputs)."""
    p = os.path.join(OUT_ROOT, *parts)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    return p


def rel(p):
    return os.path.relpath(p, ROOT)


class Log:
    """Prints and keeps every line, so each script leaves its own log file in <out>/logs/."""

    def __init__(self, name):
        self.path = out("logs", name + ".log")
        self.t0 = time.time()
        self.f = open(self.path, "w")
        self("start", time.strftime("%Y-%m-%d %H:%M:%S"), "blender", bpy.app.version_string, "out", rel(OUT))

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


def read_json(path, what=None):
    if not os.path.exists(path):
        raise SystemExit("missing %s: %s (run the step that makes it first)" % (what or "file", rel(path)))
    with open(path) as f:
        return json.load(f)


def _json_default(o):
    if isinstance(o, Vector):
        return [round(v, 5) for v in o]
    if isinstance(o, Matrix):
        return [[round(v, 6) for v in row] for row in o]
    if hasattr(o, "tolist"):
        return o.tolist()
    if hasattr(o, "item"):
        return o.item()
    raise TypeError(type(o))


def r(v, n=4):
    if hasattr(v, "__len__") and not isinstance(v, str):
        return [round(float(x), n) for x in v]
    return round(float(v), n)


def empty_scene(fps=None):
    """An empty scene; fps (frames a second) is set only when given (the caller reads it from a file)."""
    bpy.ops.wm.read_homefile(use_empty=True)
    sc = bpy.context.scene
    if fps:
        set_fps(sc, fps)
    return sc


def set_fps(sc, fps):
    sc.render.fps = int(round(fps))
    sc.render.fps_base = sc.render.fps / float(fps)


def scene_fps(sc=None):
    sc = sc or bpy.context.scene
    return sc.render.fps / sc.render.fps_base


def import_fbx(path):
    """Imports an FBX (the importer sets the scene's frame rate from the file); returns (armature, meshes, action,
    fps)."""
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
    return arm, meshes, act, scene_fps()


def import_glb(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]


# ------------------------------------------------------------------------------------------------ glTF files
def glb_parts(path):
    with open(path, "rb") as f:
        data = f.read()
    ln = struct.unpack("<I", data[12:16])[0]
    js = json.loads(data[20:20 + ln])
    bin_ = b""
    p = 20 + ln
    if p + 8 <= len(data):
        bl = struct.unpack("<I", data[p:p + 4])[0]
        bin_ = data[p + 8:p + 8 + bl]
    return js, bin_


def glb_json(path):
    return glb_parts(path)[0]


def glb_anim_fps(path):
    """The key rate of a GLB's animations: the median step between its keys' times (glTF stores seconds)."""
    js, bin_ = glb_parts(path)
    steps = []
    for an in js.get("animations", []):
        for smp in an.get("samplers", [])[:3]:
            acc = js["accessors"][smp["input"]]
            if acc["count"] < 3:
                continue
            bv = js["bufferViews"][acc["bufferView"]]
            off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
            ts = struct.unpack("<%df" % acc["count"], bin_[off:off + 4 * acc["count"]])
            steps += [b - a for a, b in zip(ts, ts[1:]) if b > a]
    if not steps:
        return None
    steps.sort()
    return 1.0 / steps[len(steps) // 2]


def glb_extras(path):
    """Each animation's extras, read straight from the GLB's JSON chunk (what an engine gets)."""
    js = glb_json(path)
    return {a.get("name"): a.get("extras", {}) for a in js.get("animations", [])}


# ------------------------------------------------------------------------------------------------ small things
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


def view3d_override():
    """A 3D-view context for Auto-Rig Pro operators in background mode (tested 2026-11-01)."""
    scr = bpy.data.screens.get("Layout") or bpy.data.screens[0]
    area = next(a for a in scr.areas if a.type == "VIEW_3D")
    region = next(rg for rg in area.regions if rg.type == "WINDOW")
    return dict(screen=scr, area=area, region=region, space_data=area.spaces.active)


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


def frames(seconds, fps):
    """A duration in seconds as a whole number of frames at fps (at least 1)."""
    return max(1, int(round(seconds * fps)))


def deg(x):
    return math.degrees(x)
