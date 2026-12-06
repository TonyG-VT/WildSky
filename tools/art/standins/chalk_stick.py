"""Rafi's chalk stick, built by script (the prop-modeling skill's kit).

A part-used stick of white chalk, 1 cm thick and 6 cm long: the stick Rafi's pinch hold and chalk clips were
made for (art/3d/characters/README.md, "Rafi's chalk board"). The game hangs it on R_PinchSocket while he holds
it and stands it in the board's tray, tip down, the rest of the time.

In the file (glTF axes): the origin is the stick's middle, its length runs along +Y, the writing tip is at +Y.
`spot.chalk_tip` marks the middle of the tip's face, its +Z pointing out along the stick. One mesh, one
material, no texture (its look comes after the style lock), no collision (it is held, never walked on).

Run with the studio's Blender, in the background, from anywhere:

  ~/Code/nerdy-games/.blender-studio/blender.sh -b --disable-autoexec --offline-mode --python-exit-code 1 \
      --python tools/art/standins/chalk_stick.py -- --spec art/3d/standins/chalk-stick/chalk-stick.size.json \
      --out art/3d/standins/chalk-stick [--blend FILE.blend]

It writes OUT/chalk-stick.glb and OUT/build-report.json, and stops without a file if the stick misses its spec.
"""
import argparse
import math
import os
import sys

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.expanduser("~/.claude/skills/prop-modeling/scripts"))
import propkit as K  # noqa: E402
from mathutils import Euler  # noqa: E402

SEGS = 16                 # a multiple of 8, so points lie on both middle planes
R = 0.005                 # the stick's radius: gestures.CHALK_RADIUS
LENGTH = 0.06             # gestures.CHALK["length"]
# The writing end keeps the stick's full width to within TIP_EASE of its face: Rafi's chalk clips put the rim of
# a full-width end 0.2 mm off the slate, so a tip worn narrower would hang a millimetre clear of every mark.
TIP_EASE = 0.0003
# The back end, the one he doesn't write with, is the worn one: a blunt cone over its last 3 mm
# (distance in from the back end's face, radius there)
WEAR = ((0.0, 0.0030), (0.001, 0.0042), (0.003, R))
COLOUR = (0.93, 0.92, 0.87)   # chalk white, a little warm; a stand-in colour until the look is approved


def build(spec, out_dir, blend=None):
    K.reset()
    mat = K.flat_mat("chalk-stick.chalk", COLOUR, rough=0.95)
    half = LENGTH / 2
    # rings from the back end (Blender -Z) to the tip (+Z): (height, radius)
    rings = [(-half + d, r) for d, r in WEAR] + [(half - TIP_EASE, R), (half, R - TIP_EASE)]
    verts, faces, face_uv = [], [], []
    v_of = [0.8 * (z + half) / LENGTH for z, _r in rings]
    for z, r in rings:
        for i in range(SEGS):
            a = 2 * math.pi * i / SEGS          # points on both middle planes, and the full 1 cm across them
            verts.append((r * math.cos(a), r * math.sin(a), z))
    # the side: one quad per segment and band, with a plain wrap-round UV (u round the stick, v along it), so a
    # texture can go on after the style lock
    for k in range(len(rings) - 1):
        for i in range(SEGS):
            j = (i + 1) % SEGS
            faces.append((k * SEGS + i, k * SEGS + j, (k + 1) * SEGS + j, (k + 1) * SEGS + i))
            u0, u1 = i / SEGS, (i + 1) / SEGS
            face_uv.append(((u0, v_of[k]), (u1, v_of[k]), (u1, v_of[k + 1]), (u0, v_of[k + 1])))
    back, tip = len(verts), len(verts) + 1
    verts += [(0.0, 0.0, -half), (0.0, 0.0, half)]
    top = (len(rings) - 1) * SEGS

    def cap_uv(v, centre_u):
        x, y, _z = verts[v]
        return (centre_u + x / (8 * R), 0.9 + y / (20 * R))

    for i in range(SEGS):
        j = (i + 1) % SEGS
        faces.append((back, j, i))               # the back end's cap, facing -Z
        face_uv.append(tuple(cap_uv(v, 0.25) for v in (back, j, i)))
        faces.append((tip, top + i, top + j))    # the tip's face, facing +Z
        face_uv.append(tuple(cap_uv(v, 0.75) for v in (tip, top + i, top + j)))
    stick = K.mesh_obj("chalk-stick.mesh", verts, faces, [mat])
    me = stick.data
    uv = me.uv_layers.new(name="UVMap")
    for poly, uvs in zip(me.polygons, face_uv):
        assert tuple(poly.vertices) == tuple(faces[poly.index]), "face order changed"
        for li, t in zip(poly.loop_indices, uvs):
            uv.data[li].uv = t
    for poly in me.polygons:
        poly.use_smooth = True
    # sharp where faces meet at 40 degrees or more: the worn cone's rings and both ends stay crisp
    me.set_sharp_from_angle(angle=math.radians(40.0))
    me.update()

    size_bad = K.size_problems([stick], spec)
    closed = K.closed_report(stick)
    problems = list(size_bad)
    if not closed.get("closed", False):
        problems.append(f"the stick's mesh is not closed: {closed}")
    got = K.measure([stick])
    lo, hi = got["lo"], got["hi"]
    if abs(lo[2] + half) > 1e-6 or abs(hi[2] - half) > 1e-6 or abs(lo[0] + hi[0]) > 1e-6 or abs(lo[1] + hi[1]) > 1e-6:
        problems.append(f"the origin is not the stick's middle: bounds {lo} to {hi}")

    root = K.root(spec["id"], extras={
        "what": spec["what"],
        "size_m_width_height_depth": [spec["size_m"]["width"], spec["size_m"]["height"], spec["size_m"]["depth"]],
        "units_per_metre": spec["units_per_metre"],
        "pivot": "the stick's middle, on its axis; its length along +Y, the writing tip at +Y (as R_PinchSocket holds it)",
        "held_on": "R_PinchSocket: centred on the socket, along its +Y (attach it keeping its world size: the rig's Armature node is scaled)",
        "in_the_tray": "upright in the tray's hole, tip down, 4 mm in: its middle at the clip's chalk_tray_m",
        "size_source": spec["sources"][0]["source"]})
    K.parent_keep(stick, root)
    # the tip's face: an empty whose +Z (in the file) points out along the stick. In Blender the stick runs along
    # +Z and a node's file +Z is its Blender -Y, so the empty is turned -90 degrees about X.
    K.marker("spot.chalk_tip", (0.0, 0.0, half), root, rot=Euler((math.radians(-90.0), 0.0, 0.0)).to_matrix(),
             extras={"what": "the middle of the writing tip's face; +Z points out along the stick"}, size=0.01)

    report = {"id": spec["id"], "built_m": {k: round(got[k], 6) for k in ("width", "height", "depth")},
              "spec_m": spec["size_m"], "triangles": K.tris(stick), "materials": 1, "closed": closed,
              "markers": ["spot.chalk_tip"], "problems": problems}
    os.makedirs(out_dir, exist_ok=True)
    if problems:
        K.dump(report, os.path.join(out_dir, "build-report.json"))
        raise SystemExit("the chalk stick misses its spec, nothing exported:\n  " + "\n  ".join(problems))
    glb = K.export_glb(os.path.join(out_dir, "chalk-stick.glb"), root, units_per_metre=spec["units_per_metre"])
    report["glb"] = os.path.basename(glb)
    report["glb_bytes"] = os.path.getsize(glb)
    if blend:
        K.save_blend(blend)
        report["blend"] = blend
    K.dump(report, os.path.join(out_dir, "build-report.json"))
    print("PROP_DONE", glb)
    return report


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--spec", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--blend")
    a = ap.parse_args(K.args())
    build(K.load_spec(a.spec), os.path.abspath(a.out), a.blend)
