"""Film a character GLB's clips in Blender with Cycles on the CPU, from the same plan files as the engine runner.

Why it exists: on 2026-12-06 the Mac's desktop session restarted under the demo's jobs, and nothing started
before it could reach the graphics chip or launch a browser any more. Cycles on the CPU needs neither, so this
made the films that judge Rafi's motion (planted feet at the clip's own travel speed, the raised arm beside his
head). It shows the file's motion as Blender plays it, not the game: the in-engine film comes from
engine-tests/standins/rafi/run.mjs once a browser can start.

  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python-exit-code 1 \
      --python tools/art/standins/render_film.py -- --glb RAFI.glb --plan PLAN.json --out DIR --name NAME \
      [--motion RAFI.motion.json] [--camera body|front|feet|head|side] [--size 1920x1080] [--fps 30]
      [--samples 16] [--frames-only] [--every N]

The plan is a JSON list, as run.mjs takes it:
  { "clip": "idle", "from": 0, "to": 3 }                       part of a clip (seconds)
  { "clip": "walk", "loops": 2, "travel": true, "follow": true }   a loop played twice, the character moved at
                                                               the clip's recorded travel speed (--motion,
                                                               travel_speed_mps) over a checkered floor (0.5 m
                                                               squares), the camera keeping its place beside it
  { "camera": "feet" }                                         cut to another view
Steps that name a "stick" or "clearMarks" are the engine page's and are skipped here.

It writes DIR/NAME.mp4 (H.264) through ffmpeg, and DIR/NAME.film.json (each frame's clip, clip time and travel).
--every N renders every Nth frame only (a quick look); --frames-only leaves the PNG frames and makes no film.
The character faces glTF +X (Blender +X); its right is Blender -Y.
"""
import argparse
import json
import math
import os
import subprocess
import sys
import time

import bpy
from mathutils import Vector

CAMERAS = {   # eye and target in the character's own frame (Blender axes: X forward, Y its left, Z up), lens mm
    "body": ((2.7, -1.5, 0.95), (0.0, 0.1, 0.58), 55),
    "front": ((3.4, 0.13, 0.8), (0.0, 0.13, 0.58), 60),
    "side": ((0.1, -3.4, 0.75), (0.1, 0.0, 0.58), 60),
    "feet": ((0.25, -1.7, 0.3), (0.03, 0.1, 0.1), 85),
    "head": ((1.35, -0.75, 1.08), (0.0, 0.1, 0.98), 70),
}


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--glb", required=True)
    p.add_argument("--plan", required=True)
    p.add_argument("--out", required=True)
    p.add_argument("--name", required=True)
    p.add_argument("--motion")
    p.add_argument("--camera", default="body")
    p.add_argument("--size", default="1920x1080")
    p.add_argument("--fps", type=int, default=30)
    p.add_argument("--samples", type=int, default=16)
    p.add_argument("--every", type=int, default=1)
    p.add_argument("--frames-only", action="store_true")
    return p.parse_args(a)


def main():
    a = args()
    plan = json.load(open(a.plan))
    motion = json.load(open(a.motion)) if a.motion else None
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = a.fps
    bpy.ops.import_scene.gltf(filepath=a.glb)
    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    acts = {x.name: x for x in bpy.data.actions}
    if arm.animation_data is None:
        arm.animation_data_create()
    for tr in list(arm.animation_data.nla_tracks):
        tr.mute = True

    # the character rides on an empty, which a travelling step moves along its facing (+X); the camera rides
    # on a second empty that follows it when the step says so
    place = bpy.data.objects.new("place", None)
    sc.collection.objects.link(place)
    for o in [o for o in bpy.data.objects if o.parent is None and o not in (place,)]:
        o.parent = place
    rig = bpy.data.objects.new("camera-rig", None)
    sc.collection.objects.link(rig)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    sc.collection.objects.link(cam)
    cam.parent = rig
    sc.camera = cam

    def set_camera(name):
        eye, target, lens = CAMERAS[name]
        cam.location = eye
        d = (Vector(target) - Vector(eye)).normalized()
        cam.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens

    # a plain test light and a checkered floor (0.5 m squares), so a sliding foot shows
    w = bpy.data.worlds.new("w")
    sc.world = w
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.72, 0.8, 0.9, 1)
    bg.inputs[1].default_value = 0.9
    for nm, energy, rot in (("sun", 3.0, (50, 0, 120)), ("fill", 0.8, (60, 0, -60))):
        light = bpy.data.objects.new(nm, bpy.data.lights.new(nm, "SUN"))
        sc.collection.objects.link(light)
        light.data.energy = energy
        light.data.angle = math.radians(3)
        light.rotation_euler = tuple(math.radians(v) for v in rot)
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
    floor = bpy.context.object
    m = bpy.data.materials.new("floor")
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.9
    chk = nt.nodes.new("ShaderNodeTexChecker")
    chk.inputs["Color1"].default_value = (0.47, 0.5, 0.45, 1)
    chk.inputs["Color2"].default_value = (0.38, 0.41, 0.37, 1)
    chk.inputs["Scale"].default_value = 2.0            # object coordinates in metres: 0.5 m squares
    tc = nt.nodes.new("ShaderNodeTexCoord")
    nt.links.new(tc.outputs["Object"], chk.inputs["Vector"])
    nt.links.new(chk.outputs["Color"], bsdf.inputs["Base Color"])
    floor.data.materials.append(m)

    W, H = [int(v) for v in a.size.split("x")]
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = a.samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.use_persistent_data = True
    sc.render.image_settings.file_format = "PNG"
    sc.view_settings.view_transform = "Standard"

    out = os.path.abspath(a.out)
    frames_dir = os.path.join(out, a.name + "-frames")
    os.makedirs(frames_dir, exist_ok=True)
    set_camera(a.camera)
    rows, n, started = [], 0, time.time()
    for s in plan:
        if "camera" in s:
            if isinstance(s["camera"], str) and s["camera"] in CAMERAS:
                set_camera(s["camera"])
            continue
        if "clip" not in s:
            continue
        act = acts.get(s["clip"])
        if act is None:
            raise SystemExit(f"the file has no clip named {s['clip']}; it has {sorted(acts)}")
        arm.animation_data.action = act
        try:
            if len(act.slots):
                arm.animation_data.action_slot = act.slots[0]
        except Exception as ex:   # an older action without slots
            print("slot", ex)
        f0, f1 = act.frame_range
        length = (f1 - f0) / a.fps
        start, end = s.get("from", 0.0), s.get("to", length)
        loops = s.get("loops", 1)
        speed = 0.0
        if s.get("travel"):
            speed = ((motion or {}).get("actions", {}).get(s["clip"], {}) or {}).get("travel_speed_mps")
            if not isinstance(speed, (int, float)):
                raise SystemExit(f'"travel" needs --motion with a travel_speed_mps for {s["clip"]}')
        count = max(1, round((end - start) * loops * a.fps))
        for i in range(count):
            played = i / a.fps
            t = start + (played % (end - start) if loops > 1 else played)
            travel = speed * played
            place.location = (travel, 0.0, 0.0)
            rig.location = (travel if s.get("follow") else 0.0, 0.0, 0.0)
            fr = f0 + t * a.fps
            sc.frame_set(int(math.floor(fr)), subframe=fr - math.floor(fr))
            rows.append({"frame": n, "film_s": n / a.fps, "clip": s["clip"], "t": round(t, 4), "travel_m": round(travel, 4)})
            if n % a.every == 0:
                sc.render.filepath = os.path.join(frames_dir, f"{n // a.every:05d}.png")
                bpy.ops.render.render(write_still=True)
            n += 1
    took = time.time() - started
    json.dump({"name": a.name, "glb": os.path.abspath(a.glb), "renderer": "Blender Cycles on the CPU (not the game engine)",
               "fps": a.fps / a.every, "size": [W, H], "samples": a.samples, "frames": n, "render_seconds": round(took, 1),
               "rows": rows}, open(os.path.join(out, a.name + ".film.json"), "w"), indent=1)
    print(f"FILM_FRAMES {n} in {took:.0f} s -> {frames_dir}")
    if not a.frames_only:
        film = os.path.join(out, a.name + ".mp4")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(a.fps / a.every), "-i",
                        os.path.join(frames_dir, "%05d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "16",
                        "-movflags", "+faststart", film], check=True)
        for f in os.listdir(frames_dir):
            os.remove(os.path.join(frames_dir, f))
        os.rmdir(frames_dir)
        print("FILM", film)


main()
