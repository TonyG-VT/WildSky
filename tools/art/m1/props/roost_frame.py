"""The roost frame, from its Tripo source (art/3d/source/tripo/props/roost-frame, the low model), at real size,
with the ten perch spots (roost.perches).

The Tripo frame is two wooden posts on stone footings with two beams between them, brass plates, rope
wraps, and a pennant and lantern on one post. Its proportions don't hold the kit's perch layout as they come
(the beams 0.56 m apart where the perch rows are 0.8 m apart, the span too short), so the script re-fits it
without changing its parts:
  - turns it square to the axes (Tripo left it 14.3 degrees off), front (the pennant's face) to glTF +Z;
  - scales it by S = 3.0 (posts 0.2 m thick);
  - stretches only the span between the posts' inner faces, so they stand at x = +-1.52 m: the outer perches'
    edges are at +-1.50 m (columns +-1.28 m, 0.44 m wide), 2 cm clear of the posts;
  - moves the beams up and down with a piecewise-linear height map, so each beam's top is 0.06 m under its
    perch row (0.34 m and 1.14 m): the shared perch is 0.06 m deep and rests on it. The beams keep their
    thickness (0.12 m); the plain post between the beams takes the stretch; the stone footings are squashed
    to 0.14 m tall to make room under the low beam; above the high beam everything is 1.2 x taller.
    The pennant and lantern (outside the right post) keep the upper part's map so they don't tear.
Pivot (anchor.roost): the front middle of the roost at deck height, the frame's front-most point (the
footings' front faces) on the plane z = 0, so the whole roost lies behind it (z <= 0); it faces +Z.
Perch spots perch-spot.01 to .10: the middle of each perch's standing surface, fill order (top row left to
right, then the bottom row), on the beams' centre line.
Collision: a closed box for each piece, each its own node: roost-frame.footing.L and .R, roost-frame.post.L and .R
(with what is wrapped round them), roost-frame.beam.low and .high (their tops the beams' tops, where the perches
rest) and roost-frame.pennant-lantern (L is -X, the left seen from the front).

Run: Blender -b --factory-startup --python tools/art/m1/props/roost_frame.py
"""
import math
import os
import sys

import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

S = 3.0                     # metres per Tripo unit for the posts, footings and depth
X_IN = 1.52                 # posts' inner faces
COLS = [-1.28, -0.64, 0.0, 0.64, 1.28]
ROWS = [1.2, 0.4]           # top row first (fill order)
PERCH_DEPTH = 0.06          # the shared perch hangs this far below its spot
TOP_SLOPE = 3.6             # metres per unit above the high beam
TEX_PX = 2048


def smooth01(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def build():
    K.reset()
    ob = K.import_tripo("roost-frame", "roost-frame.wood")
    co = K.coords(ob)
    z0 = co[:, 2].min()
    zn = co[:, 2] - z0
    # 1. square to the axes: the beams' direction (vertices of the long middle triangles)
    me = ob.data
    me.calc_loop_triangles()
    tri = np.array([t.vertices[:] for t in me.loop_triangles])
    cen = co[tri].mean(1)
    mid = np.unique(tri[np.abs(cen[:, 1]) < 0.25])
    q = co[mid][:, :2]
    _, _, vt = np.linalg.svd(q - q.mean(0))
    d = vt[0] if vt[0][1] > 0 else -vt[0]
    ang = math.atan2(d[0], d[1])
    R = np.array([[math.cos(ang), -math.sin(ang)], [math.sin(ang), math.cos(ang)]])
    co[:, :2] = co[:, :2] @ R.T
    # then a quarter turn: Tripo's +Y (the long axis) becomes +X, Tripo's +X (the pennant's face) becomes -Y (front)
    u = co[:, 1].copy()           # along the frame
    v = -co[:, 0].copy()          # depth, + is toward the back
    # 2. measure (Tripo units): beams, posts
    me_mid = np.abs(u) < 0.25
    tri_mid = np.unique(tri[np.abs(cen[:, 1]) < 0.25])
    zb = zn[tri_mid]
    lo = tri_mid[(zb > 0.15) & (zb < 0.27)]
    hi = tri_mid[(zb > 0.30) & (zb < 0.43)]
    Lr0, Lr1 = zn[lo].min(), zn[lo].max()
    Ur0, Ur1 = zn[hi].min(), zn[hi].max()
    v_c = (v[lo].min() + v[lo].max()) / 2
    beam_half_depth = (v[lo].max() - v[lo].min()) / 2
    sl = (zn > 0.115) & (zn < 0.135)
    inL, outL = -u[sl & (u < -0.2)].max(), -u[sl & (u < -0.2)].min()
    inR, outR = u[sl & (u > 0.2)].min(), u[sl & (u > 0.2)].max()
    u_c = (inR - inL) / 2          # centre between the inner faces
    u = u - u_c
    u_in = (inL + inR) / 2
    u_outR = outR - u_c
    # plates: what lies within 0.06 of the inner faces at the beams' heights reaches a little above and below them
    near = (np.abs(np.abs(u) - u_in) < 0.06) & (np.abs(u) < u_in + 0.005)
    Lp0 = zn[near & (zn > Lr0 - 0.02) & (zn < Lr0 + 0.005)].min()
    Lp1 = zn[near & (zn > Lr1 - 0.005) & (zn < Lr1 + 0.02)].max()
    Up0 = zn[near & (zn > Ur0 - 0.02) & (zn < Ur0 + 0.005)].min()
    Up1 = zn[near & (zn > Ur1 - 0.005) & (zn < Ur1 + 0.02)].max()
    foot_top = zn[(np.abs(u) > u_in) & (zn < 0.09) & (np.abs(v - v_c) > 0.06)].max()
    print("MEASURE angle %.3f deg, beams lo %.4f-%.4f hi %.4f-%.4f, plates lo %.4f-%.4f hi %.4f-%.4f, inner faces %.4f/%.4f "
          "outer R %.4f, footing top %.4f, beam half depth %.4f" % (math.degrees(ang), Lr0, Lr1, Ur0, Ur1, Lp0, Lp1, Up0, Up1,
                                                                   inL, inR, u_outR, foot_top, beam_half_depth))
    # 3. the height map (Tripo units above the base -> metres)
    top_lo, top_hi = ROWS[1] - PERCH_DEPTH, ROWS[0] - PERCH_DEPTH        # 0.34, 1.14
    rope0 = 0.288                                  # the left post's rope wrap hangs from just under the high beam
    knots = [(0.0, 0.0), (foot_top, 0.14), (0.100, 0.175),
             (Lp0, top_lo - (Lr1 - Lp0) * S), (Lr1, top_lo), (Lp1, top_lo + 0.0002),
             (rope0, top_hi - (Ur1 - rope0) * S), (Ur1, top_hi), (Up1, top_hi + 0.0002),
             (zn.max() + 1e-6, top_hi + 0.0002 + (zn.max() - Up1) * TOP_SLOPE)]
    kz = np.array([k[0] for k in knots])
    kZ = np.array([k[1] for k in knots])
    assert np.all(np.diff(kz) > 0) and np.all(np.diff(kZ) >= 0), knots
    Z = np.interp(zn, kz, kZ)
    # outside the right post above its footing (the pennant and lantern, hung from its upper part): the upper map
    # carried straight down, so they keep their shape; blended in over 0.02 units beside the post
    Z_up = top_hi + 0.0002 + (zn - Up1) * TOP_SLOPE
    hang = (u > u_outR) & (zn > 0.12)
    w = smooth01((u - u_outR) / 0.02) * smooth01((zn - 0.10) / 0.02)
    Z = (1 - w) * Z + w * Z_up
    # 4. along the frame: the span between the inner faces stretched to +-X_IN, the rest at S
    au = np.abs(u)
    X = np.where(au <= u_in, u * (X_IN / u_in), np.sign(u) * (X_IN + S * (au - u_in)))
    Y = (v - v_c) * S
    front = Y.min()
    Y = Y - front                     # the front-most point on y = 0 (Blender), so glTF z <= 0
    beam_y = -front                   # the beams' centre line, behind the pivot
    K.set_coords(ob, np.stack([X, Y, Z], 1))
    tex = K.shrink_textures([ob], TEX_PX, "roost-frame")
    root = K.root("roost-frame", extras={
        "pivot": "anchor.roost: the front middle of the roost at deck height (the footings' front faces on z = 0); faces +Z",
        "perch_rows_m": ROWS, "perch_columns_m": COLS, "beam_tops_m": [round(top_hi, 4), round(top_lo, 4)],
        "perch_spot_z_m": round(-beam_y, 4), "source": "Tripo (art/3d/source/tripo/props/roost-frame, low model), re-fitted by script"})
    K.parent_keep(ob, root)
    # 5. perch spots, fill order
    k = 0
    for zrow in ROWS:
        for x in COLS:
            k += 1
            K.marker("perch-spot.%02d" % k, (x, beam_y, zrow), root, extras={"row": "top" if zrow == ROWS[0] else "bottom",
                     "fill_order": k, "what": "the middle of the perch's standing surface; the perch faces +Z"})
    # 6. collision: footings, posts (with what is wrapped round them), beams, the pennant and lantern; boxes, each
    # its own closed node (L: -X, the left seen from the front; R: +X)
    P = np.stack([X, Y, Z], 1)
    boxes = []

    def bbox(m, pad=0.0):
        p = P[m]
        return p.min(0) - pad, p.max(0) + pad
    for side in (-1, 1):
        sd = "L" if side < 0 else "R"
        ft = (np.sign(u) == side) & (Z <= 0.1401) & (au > u_in - 0.1)
        boxes.append(("footing." + sd, bbox(ft)))
        post = (np.sign(u) == side) & (au > u_in - 0.004) & (Z > 0.14)
        if side > 0:
            post &= (u <= u_outR + 0.004) | (Z > top_hi + 0.25) & (u <= u_outR + 0.03)
        boxes.append(("post." + sd, bbox(post)))
    for nm, zt in (("beam.low", top_lo), ("beam.high", top_hi)):
        boxes.append((nm, (np.array([-X_IN, beam_y - beam_half_depth * S, zt - (Lr1 - Lr0) * S]),
                           np.array([X_IN, beam_y + beam_half_depth * S, zt]))))
    flag = hang & (u > u_outR + 0.01)
    if flag.any():
        boxes.append(("pennant-lantern", bbox(flag)))
    names = []
    for nm, (mn, mx) in boxes:
        cn = "roost-frame.%s.collision" % nm
        names.append(K.collision(K.box(cn, tuple(mn), tuple(mx)), cn, root).name)
    root["collision_nodes"] = names
    out = os.path.join(K.OUT, "roost-frame")
    K.export_glb(os.path.join(out, "roost-frame.glb"), root)
    K.save_blend(os.path.join(out, "roost-frame.blend"))
    print("ROOST_DONE", "bbox", P.min(0).round(3), P.max(0).round(3), "beam y", round(beam_y, 4), "textures", tex)


if __name__ == "__main__":
    build()
