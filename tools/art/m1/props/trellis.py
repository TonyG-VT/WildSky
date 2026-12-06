"""The brass-rung trellis, built exactly to the motion proof's trellis spec.

Source of truth: tools/anim/specs/trellis.json (the motion proof's spec, byte for byte) and the test scene its
climb clips were fitted to (local/out/skywright-test-trellis.glb, made by climb_lib.build_trellis). The rungs,
rails and brackets here are made the same way (the same Blender primitives, vertex counts and sizes) and then
turned a quarter turn about the vertical, so the climbable face looks along glTF +Z (the kit's front) instead
of the test scene's -X. Nothing else changes: the trellis foot (the ground point under the middle of the rung
axes) is the pivot, as in the test file's trellis_foot node.

The trellis's own frame, glTF axes: +Y up; the climber stands on the +Z side; the wall it is fixed to is
behind it at z = -wall_x (-0.16 m), the roof slab's front edge at z = -roof_edge_x (-0.045 m), its top at
y = roof_z (3.58088 m); the rails are at x = -0.25 (rail.L, the climber's left) and x = +0.25 (rail.R).

Run: Blender -b --factory-startup --python tools/art/m1/props/trellis.py
"""
import json
import math
import os
import sys

import bpy
from mathutils import Euler, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

with open(K.TRELLIS_SPEC) as f:
    SP = json.load(f)
SPAN = 2 * SP["rail_y"]
ROOF_Z = SP["rungs"] * SP["spacing"]                  # 3.58088: the top rung's top is flush with the roof's top
RAIL_TOP = ROOF_Z + SP["rail_above"]                  # 4.31788
SLAB_UNDER = ROOF_Z - SP["roof_t"]                    # 3.50088: the roof slab's underside
TURN = Matrix.Rotation(math.pi / 2, 4, "Z")           # test frame (climber looks +X) -> kit frame (climber looks +Y in Blender)


def rung_z(k):
    return k * SP["spacing"] - SP["rung_r"]


def bracket_heights():
    return [z if z >= 0 else ROOF_Z + z for z in SP["bracket_z"]]


def _cyl(name, r, length, loc, axis, mat, verts=32, tile=0.5):
    """climb_lib._cyl, then the quarter turn, then cylindrical UVs in metres."""
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=length, location=(0, 0, 0))
    o = bpy.context.active_object
    o.name = name
    o.data.name = name
    rot = (0, 0, 0)
    if axis == "Y":
        rot = (math.pi / 2, 0, 0)
    elif axis == "X":
        rot = (0, math.pi / 2, 0)
    # the object transform climb_lib gives it (location, then rotation), then the quarter turn, baked into the mesh
    o.data.transform(TURN @ Matrix.Translation(loc) @ Euler(rot, "XYZ").to_matrix().to_4x4())
    o.matrix_world = Matrix.Identity(4)
    for p in o.data.polygons:
        p.use_smooth = len(p.vertices) == 4
    o.data.materials.append(mat)
    cyl_uv(o, tile)
    return o


def cyl_uv(o, tile):
    """U around the bar, V along it, both in metres / tile."""
    import numpy as np
    me = o.data
    co = K.coords(o)
    c = co.mean(0)
    u, s, vt = np.linalg.svd(co - c)
    ax = vt[0]
    ref = vt[1]
    ref2 = np.cross(ax, ref)
    uvl = me.uv_layers.active.data if me.uv_layers else me.uv_layers.new(name="UVMap").data
    r = float(np.median(np.linalg.norm((co - c) - np.outer((co - c) @ ax, ax), axis=1)))
    for p in me.polygons:
        pts = [co[me.loops[li].vertex_index] - c for li in p.loop_indices]
        angs = [math.atan2(float(q @ ref2), float(q @ ref)) for q in pts]
        if len(p.vertices) == 4 and max(angs) - min(angs) > math.pi:
            angs = [a + 2 * math.pi if a < 0 else a for a in angs]
        for li, q, a in zip(p.loop_indices, pts, angs):
            if len(p.vertices) == 4:
                uvl[li].uv = (a * r / tile, float(q @ ax) / tile)
            else:
                uvl[li].uv = (0.5 + float(q @ ref) / tile, 0.5 + float(q @ ref2) / tile)


def build():
    K.reset()
    brass = K.shared_mat("tex.brass", "brass")
    root = K.root("trellis", extras={
        "rung_spacing_m": SP["spacing"], "rung_count": SP["rungs"], "rung_radius_m": SP["rung_r"],
        "rung_diameter_m": 2 * SP["rung_r"], "first_rung_center_height_m": round(rung_z(1), 5),
        "first_rung_top_height_m": SP["spacing"], "rail_radius_m": SP["rail_r"], "rail_spacing_m": SPAN,
        "rail_top_m": round(RAIL_TOP, 5), "roof_top_m": round(ROOF_Z, 5),
        "wall_face_behind_rung_axis_m": SP["wall_x"] - SP["rung_x"], "roof_edge_behind_rung_axis_m": SP["roof_edge_x"],
        "roof_slab_thickness_m": SP["roof_t"],
        "collision_nodes": ["trellis.collision", "trellis.rail.L.collision", "trellis.rail.R.collision"],
        "collision": "trellis.collision: a box from the rungs' front to the wall's face around the rungs, rails and "
                     "brackets, from the ground to the roof slab's underside (%.5f m); trellis.rail.L and .R: a thin "
                     "box around each rail from there to the rail's top, so nothing stands over the roof's walkable "
                     "top" % SLAB_UNDER,
        "pivot": "the trellis foot: the ground point under the middle of the rung axes (skywright-test-trellis.glb, "
                 "node trellis_foot), turned so the climber stands on +Z",
        "trellis_spec": json.dumps(SP)})
    parts = []
    for k in range(1, SP["rungs"] + 1):
        o = _cyl("rung.%02d" % k, SP["rung_r"], SPAN, (SP["rung_x"], 0, rung_z(k)), "Y", brass)
        o["rung"] = k
        parts.append(o)
    for s in (-1, 1):
        side = "L" if s > 0 else "R"
        parts.append(_cyl("rail." + side, SP["rail_r"], RAIL_TOP, (SP["rung_x"], s * SP["rail_y"], RAIL_TOP / 2), "Z", brass))
        for z in bracket_heights():
            arm = SP["wall_x"] - SP["rung_x"]
            parts.append(_cyl("bracket.%s.%.2f" % (side, z), SP["bracket_r"], arm,
                              (SP["rung_x"] + arm / 2, s * (SP["rail_y"] + SP["bracket_out"]), z), "X", brass, verts=12))
    for o in parts:
        K.parent_keep(o, root)
    # collision: one closed box around the rungs, rails and brackets, from the rungs' front to the wall's face, up
    # to the roof slab's underside (so none of it stands on or over the roof's walkable top, where the climber
    # steps off and on), and above that each rail's own thin box up to the rail's top (the handholds)
    ex = SP["rail_y"] + SP["bracket_out"] + SP["bracket_r"]
    col = K.box("trellis.collision", (-ex, -max(SP["rung_r"], SP["rail_r"]), 0.0), (ex, SP["wall_x"], SLAB_UNDER))
    K.collision(col, "trellis.collision", root)
    for side in ("L", "R"):
        rail = bpy.data.objects["rail." + side]
        co = [rail.matrix_world @ v.co for v in rail.data.vertices]
        lo = [min(p[i] for p in co) for i in range(3)]
        hi = [max(p[i] for p in co) for i in range(3)]
        nm = "trellis.rail.%s.collision" % side
        K.collision(K.box(nm, (lo[0], lo[1], SLAB_UNDER), (hi[0], hi[1], RAIL_TOP)), nm, root)
    # the climbable face: the plane of the rung axes, between the rail axes, from the ground to the roof's top
    K.marker("climb.trellis", (0.0, 0.0, ROOF_Z / 2), root, extras={
        "what": "the trellis's climbable face: the plane of the rung axes, facing +Z (the climber's side)",
        "width_m": SPAN, "height_m": round(ROOF_Z, 5), "bottom_m": 0.0, "top_m": round(ROOF_Z, 5),
        "rail_top_m": round(RAIL_TOP, 5), "faces": "+Z"})
    out = os.path.join(K.OUT, "trellis")
    K.export_glb(os.path.join(out, "trellis.glb"), root)
    K.save_blend(os.path.join(out, "trellis.blend"))
    print("TRELLIS_DONE", len(parts), "parts")


if __name__ == "__main__":
    build()
