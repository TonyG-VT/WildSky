"""The one shared perch mesh (roost.perches.look: made by the lead's script, with the shared brass and wood
textures, never by an AI generator). Every build places one at each of the roost frame's ten perch spots.

Shape: a square wooden pad, 0.44 m x 0.44 m on top (perch_width_m, perch_depth_m) and 45 mm thick, with its top
edges eased by 3 mm, on a brass base plate 15 mm thick that stands 6 mm proud all round, and a brass cap on each
corner. The standing surface is flat and open to the edges (no rim a Gearling's feet could catch on).
Pivot: the middle of the standing surface (the perch spot); the perch hangs below it, 0.06 m deep in all, so it
rests on the roost frame's beams, whose tops are 0.06 m under the perch rows.
Collision: perch.collision, one closed convex node, the hull of the perch as drawn, so its top is the visible
standing surface (0.434 m square of flat top inside the eased edges) and nothing of it sticks out above the plate.

Run: Blender -b --factory-startup --python tools/art/m1/props/perch.py
"""
import os
import sys

import bmesh
import bpy

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

HALF = 0.22          # half of 0.44 m
PAD_T = 0.045
PLATE_T = 0.015
LIP = 0.006
EASE = 0.003
DEPTH = PAD_T + PLATE_T   # 0.06


def build():
    K.reset()
    wood = K.shared_mat("tex.wood", "wood")
    brass = K.shared_mat("tex.brass", "brass")
    root = K.root("perch", extras={
        "standing_surface_m": [2 * HALF, 2 * HALF], "standing_surface_height_m": 0.0, "depth_below_surface_m": DEPTH,
        "pivot": "the middle of the standing surface (the perch spot); the perch faces +Z",
        "textures": "tex.wood (the pad) and tex.brass (the base plate and corner caps)"})
    pad = K.box("perch.pad", (-HALF, -HALF, -PAD_T), (HALF, HALF, 0.0), wood, tile=1.0)
    bm = bmesh.new()
    bm.from_mesh(pad.data)
    top_edges = [e for e in bm.edges if all(abs(v.co.z) < 1e-6 for v in e.verts)]
    bmesh.ops.bevel(bm, geom=top_edges, offset=EASE, segments=1, affect="EDGES", profile=0.5)
    bm.to_mesh(pad.data)
    bm.free()
    K.box_uv(pad, 1.0)
    plate = K.box("perch.plate", (-HALF - LIP, -HALF - LIP, -DEPTH), (HALF + LIP, HALF + LIP, -PAD_T), brass, tile=0.25)
    caps = []
    c0, c1 = HALF - 0.045, HALF + 0.003
    for sx in (-1, 1):
        for sy in (-1, 1):
            xa, xb = sorted((sx * c0, sx * c1))
            ya, yb = sorted((sy * c0, sy * c1))
            caps.append(K.box(f"perch.cap{sx}{sy}", (xa, ya, -PAD_T), (xb, yb, -0.008), brass, tile=0.25))
    brass_part = K.join([plate] + caps, "perch.brass")
    pad.name = pad.data.name = "perch.wood"
    for o in (pad, brass_part):
        K.parent_keep(o, root)
    # the convex hull of the drawn perch: its top is the pad's flat top (inside the 3 mm eased edges) and its
    # sides run from there down to the brass plate's lip, so the standing surface is the visible one everywhere
    pts = [tuple(o.matrix_world @ v.co) for o in (pad, brass_part) for v in o.data.vertices]
    col = K.convex_hull("perch.collision", pts)
    K.collision(col, "perch.collision", root)
    out = os.path.join(K.OUT, "perch")
    K.export_glb(os.path.join(out, "perch.glb"), root)
    K.save_blend(os.path.join(out, "perch.blend"))
    print("PERCH_DONE")


if __name__ == "__main__":
    build()
