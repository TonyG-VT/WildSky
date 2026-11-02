"""Step 6: show the climb. Renders (Workbench) from the exported files: local/out/skywright-climb.glb on
local/out/test-trellis.glb.
  sheets   local/out/render/sheet_<clip>.png: one row per key frame (each grip, step and roof contact, a few frames in
           so the fingers have closed), columns side / front (from behind) / three-quarter / close-up of a holding
           hand / close-up of a standing foot. The rungs in use are coloured: gripped yellow, stood on green.
  videos   local/out/climb-side.mp4 and local/out/climb-threequarter.mp4: the whole climb up (climb_on_bottom,
           climb_up 5 times, climb_off_top) and back down (climb_on_top, climb_down 5 times, climb_off_bottom),
           1280x720, 30 fps, encoded with /opt/homebrew/bin/ffmpeg. The loops are moved 2 rungs per repeat, as a
           game would; between climb_off_top and climb_on_top (the game turns the player round on the roof) the video
           holds each pose for a third of a second.
Run: Blender -b --python-exit-code 1 --python tools/anim/render_climb.py -- [sheets|videos|all]
"""
import json
import math
import os
import struct
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import common as C  # noqa: E402
import climb_lib as L  # noqa: E402

A = C.args()
WHAT = A[0] if A else "all"
log = C.Log("render_climb_" + WHAT)
RD = C.out("render", "x")[:-1]
ORDER = ["climb_on_bottom", "climb_up", "climb_off_top", "climb_on_top", "climb_down", "climb_off_bottom"]

sc = C.empty_scene(30)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=C.out("test-trellis.glb"))
tro = [o for o in bpy.data.objects if o not in before]
sp = next(json.loads(o["trellis_spec"]) for o in tro if "trellis_spec" in o.keys())
acts_before = set(bpy.data.actions)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=C.out("skywright-climb.glb"))
new = [o for o in bpy.data.objects if o not in before]
arm = next(o for o in new if o.type == "ARMATURE")
mesh = next(o for o in new if o.type == "MESH" and len(o.vertex_groups))
for o in new:
    if o.type == "MESH" and o is not mesh:
        o.hide_render = True
acts = {a.name.split(".")[0]: a for a in bpy.data.actions if a not in acts_before}
if arm.animation_data:
    for tr in arm.animation_data.nla_tracks:
        tr.mute = True
with open(C.out("skywright-climb.glb"), "rb") as f:
    f.read(12)
    ln, _ = struct.unpack("<II", f.read(8))
    gj = json.loads(f.read(ln))
EX = {a["name"]: a.get("extras", {}) for a in gj.get("animations", [])}
s = sp["spacing"]

# ------------------------------------------------------------------------------------------------ look
sc.render.engine = "BLENDER_WORKBENCH"
sh = sc.display.shading
sh.light = "STUDIO"
sh.color_type = "TEXTURE"
sh.show_shadows = True
sh.shadow_intensity = 0.35
sh.show_cavity = True
sh.cavity_type = "WORLD"
sc.display.render_aa = "8"
sc.render.image_settings.file_format = "PNG"
if sc.world is None:
    sc.world = bpy.data.worlds.new("World")
sc.world.color = (0.62, 0.70, 0.80)
hi_grip = L._mat("highlight_grip", (1.0, 0.86, 0.05, 1.0), 0.0, 0.5)
hi_foot = L._mat("highlight_foot", (0.10, 0.85, 0.25, 1.0), 0.0, 0.5)
rungs = {int(o.name.split(".")[1]): o for o in bpy.data.objects if o.name.startswith("rung.")}
brass = {k: list(o.data.materials) for k, o in rungs.items()}
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.clip_start = 0.02
tc = bpy.data.curves.new("label", type="FONT")
txt = bpy.data.objects.new("label", tc)
sc.collection.objects.link(txt)
txt.parent = cam
txt.data.materials.append(L._mat("label_ink", (0.02, 0.02, 0.02, 1.0), 0.0, 1.0))


def aim(eye, target, lens, label):
    cam.location = eye
    cam.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = lens
    hw = 18.0 / lens                 # half the frame's width at 1 m (36 mm sensor)
    txt.location = (-0.96 * hw, 0.47 * hw, -1.0)
    txt.scale = (0.045 * hw, 0.045 * hw, 0.045 * hw)
    tc.body = label
    bpy.context.view_layer.update()


def put(name, frame, dz=0.0):
    L.assign(arm, acts[name])
    arm.location = (0.0, 0.0, dz)
    sc.frame_set(int(frame))
    bpy.context.view_layer.update()


def wpos(bone):
    return (arm.matrix_world @ arm.pose.bones[bone].matrix).translation.copy()


def render(path, w, h):
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.resolution_percentage = 100
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def views(target):
    return [("side", target + Vector((-0.25, -3.4, 0.25)), 48),
            ("front (from behind)", target + Vector((-3.4, 0.0, 0.45)), 48),
            ("three-quarter", target + Vector((-2.3, -2.5, 0.85)), 48)]


def load_px(path):
    im = bpy.data.images.load(path)
    w, h = im.size
    px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4)[::-1]
    bpy.data.images.remove(im)
    return px


def save_px(arr, path):
    h, w = arr.shape[:2]
    im = bpy.data.images.new(os.path.basename(path), w, h, alpha=False)
    im.pixels.foreach_set(np.ascontiguousarray(arr[::-1]).ravel())
    im.filepath_raw = path
    im.file_format = "PNG"
    im.save()
    bpy.data.images.remove(im)


def contacts(name):
    return json.loads(EX.get(name, {}).get("contacts_json", "{}"))


# ------------------------------------------------------------------------------------------------ sheets
if WHAT in ("sheets", "all"):
    W1, H1 = 640, 360
    for name in ORDER:
        con = contacts(name)
        n = int(round(acts[name].frame_range[1] - acts[name].frame_range[0])) + 1
        events = []
        for key, lst in con.items():
            x, limb = key.split("_")
            for c in lst:
                a, b = c["frames"]
                f = min(a + 3, b)
                what = ("%s hand grips rung %s" % (x, c["rung"]) if c["kind"] == "rung" else "%s palm on the roof" % x) \
                    if limb == "hand" else ("%s foot on rung %s" % (x, c["rung"]) if c["kind"] == "rung" else
                                            "%s foot on the %s" % (x, c["kind"]))
                events.append((f, what, key))
        events.sort()
        if len(events) > 8:
            keep = [events[int(round(i * (len(events) - 1) / 7.0))] for i in range(8)]
            events = sorted(set(keep))
        rows = []
        for f, what, key in events:
            put(name, f)
            active = {}
            for kk, lst in con.items():
                for c in lst:
                    if c["frames"][0] <= f <= c["frames"][1]:
                        active[kk] = c
            for k, o in rungs.items():
                o.data.materials.clear()
                o.data.materials.append(brass[k][0])
            for kk, c in active.items():
                if c["kind"] == "rung" and c["rung"] in rungs:
                    o = rungs[c["rung"]]
                    o.data.materials.clear()
                    o.data.materials.append(hi_grip if kk.endswith("hand") else hi_foot)
            hip = wpos("Hip")
            tgt = Vector((0.0, 0.0, hip.z + 0.05))
            tiles = []
            for i, (vn, eye, lens) in enumerate(views(tgt)):
                aim(eye, tgt, lens, "%s  f%d  %s  [%s]" % (name, f, what, vn))
                p = os.path.join(RD, "tile.png")
                render(p, W1, H1)
                tiles.append(load_px(p))
            hk = key if key.endswith("hand") else next((k for k in active if k.endswith("hand")), "R_hand")
            fk = key if key.endswith("foot") else next((k for k in active if k.endswith("foot")), "R_foot")
            ps = wpos(hk[0] + "_PalmSocket")
            sg = 1.0 if hk[0] == "L" else -1.0       # look from the hand's own side, past the body
            aim(ps + Vector((-0.20, sg * 0.30, 0.10)), ps, 55, "%s f%d  %s close-up%s" % (
                name, f, hk.replace("_", " "), " (holding)" if hk in active else ""))
            render(os.path.join(RD, "tile.png"), W1, H1)
            tiles.append(load_px(os.path.join(RD, "tile.png")))
            fb = wpos(fk[0] + "_ToeBase")
            sg = 1.0 if fk[0] == "L" else -1.0
            # from behind and outside the foot, level with the ball, passing behind the rail: sole and rung in profile
            aim(fb + Vector((-0.45, sg * 0.55, 0.02)), fb + Vector((0.0, 0.0, -0.02)), 60, "%s f%d  %s close-up%s" % (
                name, f, fk.replace("_", " "), " (standing)" if fk in active else ""))
            render(os.path.join(RD, "tile.png"), W1, H1)
            tiles.append(load_px(os.path.join(RD, "tile.png")))
            rows.append(np.concatenate(tiles, axis=1))
        sheet = np.concatenate(rows, axis=0)
        out_p = os.path.join(RD, "sheet_%s.png" % name)
        save_px(sheet, out_p)
        log("sheet", out_p, sheet.shape, "events", [(f, w) for f, w, _ in events])
    for k, o in rungs.items():
        o.data.materials.clear()
        o.data.materials.append(brass[k][0])

# ------------------------------------------------------------------------------------------------ videos
if WHAT in ("videos", "all"):
    seq = []

    def add(name, dz, drop_last=False):
        n = int(round(acts[name].frame_range[1] - acts[name].frame_range[0])) + 1
        for f in range(n - (1 if drop_last else 0)):
            seq.append((name, f, dz, name))
    add("climb_on_bottom", 0.0, True)
    for i in range(5):
        add("climb_up", 2 * i * s, True)
    add("climb_off_top", 0.0)
    seq += [seq[-1]] * 10
    first_on_top = len(seq)
    add("climb_on_top", 0.0, True)
    seq[first_on_top:first_on_top] = [("climb_on_top", 0, 0.0, "climb_on_top")] * 10
    for j in range(5):
        add("climb_down", (8 - 2 * j) * s, True)
    add("climb_off_bottom", 0.0)
    zs = []
    for name, f, dz, _ in seq:
        put(name, f, dz)
        zs.append(wpos("Hip").z)
    k = 18
    zsm = [sum(zs[max(0, i - k):i + k + 1]) / len(zs[max(0, i - k):i + k + 1]) for i in range(len(zs))]
    log("video frames", len(seq), "hip z", round(min(zs), 2), round(max(zs), 2))
    for vn, off, lens in (("side", Vector((-0.35, -4.2, 0.35)), 38), ("threequarter", Vector((-2.9, -3.1, 1.0)), 38)):
        fd = os.path.join(RD, "frames_" + vn)
        os.makedirs(fd, exist_ok=True)
        for i, (name, f, dz, lab) in enumerate(seq):
            put(name, f, dz)
            tgt = Vector((0.05, 0.0, zsm[i] + 0.1))
            aim(tgt + off, tgt, lens, "%s  frame %d" % (lab, f))
            render(os.path.join(fd, "%05d.png" % i), 1280, 720)
        mp4 = C.out("climb-%s.mp4" % vn)
        r = subprocess.run([C.FFMPEG, "-y", "-loglevel", "error", "-framerate", "30", "-i", os.path.join(fd, "%05d.png"),
                            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "18", "-r", "30", mp4],
                           capture_output=True, text=True)
        log("video", mp4, "ffmpeg", r.returncode, r.stderr[-400:], os.path.getsize(mp4) if os.path.exists(mp4) else None)
log.done()
