# Probe: what Blender, its add-ons and the source files look like (a first look, written to local/out/probe/).
# Run: Blender -b --python-exit-code 1 --python tools/anim/probe.py -- [FBX ...]
import json
import os
import sys
import time

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "local", "out", "probe")
os.makedirs(OUT, exist_ok=True)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
lines = []


def log(*a):
    s = " ".join(str(x) for x in a)
    lines.append(s)
    print(s)


log("blender", bpy.app.version_string, "python", sys.version.split()[0])
import addon_utils  # noqa: E402
for m in addon_utils.modules():
    en = addon_utils.check(m.__name__)
    if en[1] or "rig" in m.__name__.lower() or "fbx" in m.__name__.lower():
        log("addon", m.__name__, m.bl_info.get("name"), m.bl_info.get("version"), "enabled" if en[1] else "off")
log("import_scene.fbx", hasattr(bpy.ops.import_scene, "fbx"), "wm.fbx_import", hasattr(bpy.ops.wm, "fbx_import"))
log("arp ops", sorted(n for n in dir(bpy.ops.arp))[:400])
log("screens", [s.name for s in bpy.data.screens])

for path in argv:
    t0 = time.time()
    bpy.ops.wm.read_homefile(use_empty=True)
    before = set(bpy.data.objects)
    if path.lower().endswith(".fbx"):
        bpy.ops.import_scene.fbx(filepath=path, use_anim=True)
    else:
        bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    log("\nFILE", os.path.basename(path), "objects", len(new), "in", round(time.time() - t0, 2), "s")
    sc = bpy.context.scene
    log("  scene fps", sc.render.fps, sc.render.fps_base, "frames", sc.frame_start, sc.frame_end)
    for o in new:
        log("  obj", o.name, o.type, "parent", o.parent.name if o.parent else None,
            "loc", tuple(round(v, 4) for v in o.location), "rot", tuple(round(v, 4) for v in o.rotation_euler),
            "scale", tuple(round(v, 4) for v in o.scale), "dims", tuple(round(v, 4) for v in o.dimensions))
        if o.type == "MESH":
            log("    verts", len(o.data.vertices), "polys", len(o.data.polygons),
                "groups", len(o.vertex_groups), "mats", [m.name for m in o.data.materials if m])
        if o.type == "ARMATURE":
            mw = o.matrix_world
            for b in o.data.bones:
                h = mw @ b.head_local
                t = mw @ b.tail_local
                log("    bone", b.name, "parent", b.parent.name if b.parent else None,
                    "head", tuple(round(v, 4) for v in h), "tail", tuple(round(v, 4) for v in t))
            ad = o.animation_data
            if ad and ad.action:
                a = ad.action
                log("    action", a.name, "range", tuple(a.frame_range))
            if ad:
                for tr in ad.nla_tracks:
                    for st in tr.strips:
                        log("    nla", tr.name, st.name, st.action.name if st.action else None,
                            tuple(st.action.frame_range) if st.action else None)
    log("  actions", [(a.name, tuple(a.frame_range)) for a in bpy.data.actions])

with open(os.path.join(OUT, "probe.txt"), "w") as f:
    f.write("\n".join(lines) + "\n")
