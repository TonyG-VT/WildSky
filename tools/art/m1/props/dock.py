"""The sky-dock, from its Tripo source (art/3d/source/tripo/props/dock, the low model), at real size: a short pier of
weathered planks on timber posts and stone piers, mooring posts with brass caps, a lamp post with a brass lantern, a
hand-cranked cargo crane at its far end, a crate, two sacks and a coil of rope.

What the script changes:
  - turns it square to the axes (Tripo left it 155.3 degrees round) and takes out its deck's tilt (1.9 degrees along
    it, 0.7 across) with a shear, so its posts stay upright; the land end (the stairs) is at the pivot and the dock
    reaches out along glTF +Z;
  - scales it by S = 7: planks 0.25 m wide, the deck 2.8 m wide and 5.8 m long, mooring posts 0.66 to 0.99 m tall,
    the crane 2.2 m over the deck;
  - re-spaces the stairs' three treads so the four rises from the ground to the deck are even (0.257 m, under the
    kit's 0.3 m step-up; Tripo's were 0.38, 0.17, 0.24 and 0.24 m) and flattens the treads' tops;
  - flattens the deck's top to one plane (Tripo's planks were up to 4 cm proud or sunk) 15 mm under the deck's
    top, and lays deck boards over it between the kerbs, 3 cm thick, their top on the deck's plane (Poly Haven's
    weathered planks, tinted to Tripo's deck): Tripo's planks have gaps and grooves down to the beams under them,
    and the boards make the walkable deck one flat visible surface, with its collision box exactly under it;
  - takes out the rope railing's two sagging ropes along one side (0.07 to 0.77 m up: too high to step over, too
    soft to stop a barrel), keeping its posts as mooring posts;
  - adds the low rails: a timber kerb 0.25 m high and 0.16 m wide along both sides, on the posts' line, and across
    the far end. A rolling barrel (0.9 m across) can't get over it, and the player steps over it (the kit's step-up
    is 0.3 m; the movement gate's solids list leaves the dock's low rails off because a step can carry the feet
    over them). The land end stays open for the stairs.
Collision (each convex piece its own node): the deck (dock.deck.collision, the boards' footprint), the three stair
treads as solid steps, each under the largest quadrilateral that fits the clear part of its own tread's flattened
top, measured with rays (dock.stair.1-3), the stairs' two side stringers with the lowest tread's ends, solid from
the ground up to the highest visible points measured with rays, in strips 8 cm long along the stairs so each
follows the stringer's slope (dock.stringer.L.1-n, .R.1-n, numbered from the land end), the kerbs
(dock.rail.1-3), the crane (dock.crane, dock.crane-arm, dock.crane-handle), the lamp post and its lantern, the five
mooring posts (dock.bollard.1-5), the crate, the two sacks (dock.sack, dock.sack.2), the coil, and the three stone
piers under the deck (dock.pier.1-3): hulls of the model's own vertices, boxes for the deck and kerbs.
Marker: spot.barrel, where the barrel stands, on the deck near the land end and clear of the rails, facing the land
(its +Z points back toward the stairs, so the barrel's rope loop faces whoever comes up them).
Pivot: the middle of the land end on the ground (the stairs' foot); the dock lies along +Z from it.

Run: Blender -b --factory-startup --python tools/art/m1/props/dock.py
"""
import math
import os
import sys

import bmesh
import numpy as np
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

ROT_Z_DEG = -155.3      # measured: squares the edge beams to the axes (their faces' normals, area-weighted)
S = 7.0                 # metres per Tripo unit
N_RISES = 4             # ground -> 3 treads -> deck
RAIL_H, RAIL_W = 0.25, 0.16
BARREL_FROM_LAND = 1.4  # the barrel's middle, from the deck's land edge (m)
DECK_SINK = 0.015       # Tripo's flattened deck lies this far (m) under the deck boards' top (its cracks' edges stand
                        # up to 14 mm over the planks, and stay under the boards' top)
DECK_T = 0.03           # the deck boards' thickness (m)
BODY_Z = 0.012          # (units, 84 mm) what stands on the deck: its body is what of it stands higher than this
BOARD_TILE = 3.25       # the planks texture has 13 planks a tile: 0.25 m planks, as Tripo's
TEX_PX = 2048
STRINGER_BAND = 0.08    # the stringers' collision strips' length along the stairs (m)

# Measured on the turned, sheared Tripo dock (Tripo units; x along the dock from the land end, y across it, z from
# the deck's top). The rope railing runs along +y between its posts; its ropes fill these gaps:
ROPE_GAPS = ((-0.336, -0.092), (-0.052, 0.124))
ROPE_Y = (0.205, 0.256)
ROPE_Z = (0.007, 0.125)
STAIRS_Y = (-0.068, 0.203)          # the stairs' width (their stringers' outer faces)
COIL_Y0 = 0.170                     # the coil's inner face, where the far-end kerb stops
# what stands on the deck (z from 0.002 over its top) and the stone piers under it: x0, x1, y0, y1, z0, z1
ABOVE = {
    "bollard.1": (-0.392, -0.290, -0.150, -0.070, 0.002, 0.14),   # land end, crane side
    "bollard.2": (-0.415, -0.325, 0.205, 0.292, 0.002, 0.14),     # land end, lamp side (a pair of posts)
    "bollard.3": (-0.105, -0.045, 0.200, 0.265, 0.002, 0.16),     # the rope railing's posts, kept
    "bollard.4": (0.112, 0.163, 0.200, 0.265, 0.002, 0.16),
    "bollard.5": (0.322, 0.382, -0.148, -0.085, 0.002, 0.12),     # far end, crane side
    "lamp-post": (0.163, 0.212, 0.205, 0.262, 0.002, 0.37),
    "lantern": (0.178, 0.258, 0.112, 0.205, 0.12, 0.37),
    "crane": (0.195, 0.315, -0.165, -0.030, 0.002, 0.37),
    "crane-arm": (0.185, 0.275, -0.375, -0.165, 0.10, 0.37),
    "crane-handle": (0.140, 0.195, -0.108, -0.070, 0.10, 0.17),
    "crate": (0.252, 0.368, 0.128, 0.276, 0.002, 0.10),
    "sack": (0.282, 0.381, -0.105, 0.002, 0.002, 0.09),        # crane side, by the crane
    "sack.2": (0.158, 0.260, 0.128, 0.217, 0.002, 0.08),       # lamp side, between the lamp post and the crate
    "coil": (0.366, 0.434, 0.168, 0.230, 0.002, 0.05),
}
BELOW = {
    "pier.1": (-0.392, -0.292, -0.150, -0.042, -0.40, -0.015),
    "pier.2": (-0.136, -0.028, -0.174, -0.058, -0.40, -0.015),
    "pier.3": (0.196, 0.336, -0.150, -0.014, -0.40, -0.015),
}
SOLID_NAMES = {"crane", "crane-arm", "crane-handle", "lamp-post", "lantern", "crate", "sack", "sack.2", "coil"}


def smooth01(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


def tri_data(ob):
    me = ob.data
    me.calc_loop_triangles()
    T = np.array([t.vertices[:] for t in me.loop_triangles], dtype=np.int64)
    N = np.array([t.normal[:] for t in me.loop_triangles])
    return T, N


def plateaus(xs, zs, tol=0.003, min_n=4):
    """Runs of (nearly) the same height along a profile: [(x_start, x_end, level)]."""
    out, run = [], []
    for x, z in zip(xs, zs):
        if run and abs(z - np.median([r[1] for r in run])) > tol:
            if len(run) >= min_n:
                out.append((run[0][0], run[-1][0], float(np.median([r[1] for r in run]))))
            run = []
        run.append((x, z))
    if len(run) >= min_n:
        out.append((run[0][0], run[-1][0], float(np.median([r[1] for r in run]))))
    return out


def tread_poly(R, q, top, step=0.01, dz=0.0015):
    """The clear part of a tread's flattened top (where the mesh's highest point, seen from 1 cm over the top, is
    within dz of it), as the largest quadrilateral that fits inside it: columns across the stairs every step, each
    column's clear run along them (1 mm steps); for every range of side-by-side columns, the front and back edges
    are lines fitted to the runs' ends and moved inside every run, and the range whose quadrilateral has the largest
    area wins (Tripo's tread edges are bowed, so straight edges fitted to the middle alone stop well short of the
    ends). q: the tread's flattened vertices (Blender axes, metres)."""
    def clear(x, y):
        h = R.hit((x, y, top + 0.01), (0, 0, -1))
        return h is not None and abs(h[0][2] - top) <= dz
    y_mid = float(0.5 * (q[:, 1].min() + q[:, 1].max()))
    cols = []
    for x in np.arange(q[:, 0].min() + step / 2, q[:, 0].max(), step):
        if not clear(x, y_mid):
            continue
        lo = hi = y_mid
        while clear(x, lo - 0.001):
            lo -= 0.001
        while clear(x, hi + 0.001):
            hi += 0.001
        cols.append((x, lo, hi))
    c = np.array(cols)
    best = None
    for a in range(len(c)):
        for b in range(a + 2, len(c)):
            if c[b, 0] - c[b - 1, 0] > 1.5 * step:          # a gap: the columns must stand side by side
                break
            run = c[a:b + 1]
            sb, ab = np.polyfit(run[:, 0], run[:, 1], 1)
            sf, af = np.polyfit(run[:, 0], run[:, 2], 1)
            ab = (run[:, 1] - sb * run[:, 0]).max() + 0.0005
            af = (run[:, 2] - sf * run[:, 0]).min() - 0.0005
            xa, xb = run[0, 0], run[-1, 0]
            da, db = (af + sf * xa) - (ab + sb * xa), (af + sf * xb) - (ab + sb * xb)
            if min(da, db) <= 0.05:
                continue
            area = 0.5 * (da + db) * (xb - xa)
            if best is None or area > best[0]:
                best = (area, [(xa, ab + sb * xa), (xb, ab + sb * xb), (xb, af + sf * xb), (xa, af + sf * xa)])
    return best[1]


def in_box(P, b, c):
    x0, x1, y0, y1, z0, z1 = b
    return ((P[:, 0] > x0) & (P[:, 0] < x1) & (P[:, 1] > y0) & (P[:, 1] < y1)
            & (P[:, 2] > c + z0) & (P[:, 2] < c + z1))


def build():
    K.reset()
    ob = K.import_tripo("dock", "dock.wood")
    ob.data.transform(Matrix.Rotation(math.radians(ROT_Z_DEG), 4, "Z"))
    # 1. the deck's plane (rays on its middle, top faces only); a shear z -= a x + b y levels it, posts stay upright
    R = K.Rays(ob)
    pts = []
    for x in np.arange(-0.38, 0.40, 0.01):
        for y in np.arange(-0.07, 0.21, 0.01):
            h = R.hit((x, y, 1.0), (0, 0, -1))
            if h is not None and h[1][2] > 0.97 and -0.085 < h[0][2] < -0.03:
                pts.append(h[0])
    pts = np.array(pts)
    (a, b, c), *_ = np.linalg.lstsq(np.c_[pts[:, 0], pts[:, 1], np.ones(len(pts))], pts[:, 2], rcond=None)
    P = K.coords(ob)
    P[:, 2] -= a * P[:, 0] + b * P[:, 1]
    K.set_coords(ob, P)
    T, N = tri_data(ob)
    C = P[T].mean(1)
    side = (np.abs(N[:, 2]) < 0.25) & (np.abs(N[:, 1]) > 0.85) & (C[:, 2] > c - 0.06) & (C[:, 2] < c + 0.01) & (np.abs(C[:, 1] - 0.07) > 0.15)
    dev = np.degrees(np.arctan2(N[side, 0], np.abs(N[side, 1])) * np.sign(N[side, 1]))
    print("DOCK deck plane slope %.5f, %.5f (%.2f deg along, %.2f across), top %.5f; edge beams off square by %.2f deg"
          % (a, b, math.degrees(math.atan(a)), math.degrees(math.atan(b)), c, float(np.median(dev))))
    # 2. the deck's outline: horizontal rays just under its top, at its outer faces
    R = K.Rays(ob)
    zr = c - 0.006

    def hits(o_fn, d, rng, k):
        v = [R.hit(o_fn(t), d) for t in rng]
        return float(np.median([h[0][k] for h in v if h is not None]))
    y_m = hits(lambda x: (x, -1.0, zr), (0, 1, 0), np.arange(-0.30, 0.15, 0.01), 1)
    y_p = hits(lambda x: (x, 1.0, zr), (0, -1, 0), np.arange(-0.30, 0.15, 0.01), 1)
    x_land = hits(lambda y: (-1.0, y, zr), (1, 0, 0), np.arange(-0.04, 0.18, 0.01), 0)
    x_far = hits(lambda y: (1.0, y, zr), (-1, 0, 0), np.arange(-0.02, 0.16, 0.01), 0)
    y_mid = 0.5 * (y_m + y_p)
    print("DOCK outline x %.4f..%.4f y %.4f..%.4f (units)" % (x_land, x_far, y_m, y_p))
    # 3. take out the rope railing's ropes (faces in the gaps between its posts)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    kill = []
    for f in bm.faces:
        x, y, z = f.calc_center_median()
        z -= c
        if (any(g0 < x < g1 for g0, g1 in ROPE_GAPS) and ROPE_Y[0] < y < ROPE_Y[1] and ROPE_Z[0] < z < ROPE_Z[1]
                and (z > 0.012 or f.normal.z < 0.9)):
            kill.append(f)
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()
    print("DOCK ropes: %d faces out" % len(kill))
    # 4. the stairs: tread tops along their middle (rays), the ground at their feet (their lowest vertex)
    P = K.coords(ob)
    foot = (P[:, 0] < x_land - 0.003) & (P[:, 1] > STAIRS_Y[0]) & (P[:, 1] < STAIRS_Y[1])
    z_g = float(P[foot, 2].min())
    x_front = float(P[:, 0].min())
    assert foot[np.argmin(P[:, 0])], "the land-most point is not on the stairs"
    R = K.Rays(ob)
    xs = np.arange(x_front + 0.002, x_land - 0.001, 0.002)
    zs = []
    for x in xs:
        v = [R.hit((x, y, 1.0), (0, 0, -1)) for y in (0.02, 0.07, 0.12)]
        zs.append(float(np.median([h[0][2] for h in v if h is not None])))
    tr = [p for p in plateaus(xs, zs) if p[2] < c - 0.02]
    assert len(tr) == 3, tr
    D = c - z_g
    tgt = [z_g + (i + 1) * D / N_RISES for i in range(3)]
    kz, kZ = [z_g], [z_g]
    for (_, _, lvl), t in zip(tr, tgt):
        kz += [lvl - 0.006, lvl]
        kZ += [t - 0.006, t]
    kz.append(c)
    kZ.append(c)
    assert np.all(np.diff(kz) > 0) and np.all(np.diff(kZ) > 0), (kz, kZ)
    w = smooth01((x_land - P[:, 0]) / 0.004) * ((P[:, 1] > STAIRS_Y[0]) & (P[:, 1] < STAIRS_Y[1]))
    z = P[:, 2]
    zmap = np.where((z >= z_g) & (z <= c), np.interp(z, kz, kZ), z)
    P[:, 2] = z + w * (zmap - z)
    print("DOCK stairs: ground %.4f, treads %s -> %s, deck %.4f; rises %s m (Tripo's %s m)" % (
        z_g, [round(p[2], 4) for p in tr], [round(t, 4) for t in tgt], c,
        [round(S * D / N_RISES, 4)] * N_RISES, [round(S * (v1 - v0), 3) for v0, v1 in zip([z_g] + [p[2] for p in tr], [p[2] for p in tr] + [c])]))
    # 5. flatten: the treads' tops and the deck's top (vertices of top faces near each level)
    K.set_coords(ob, P)
    T, N = tri_data(ob)
    C = P[T].mean(1)
    up = N[:, 2] > 0.95
    grp = K.twins(P)                    # (with the vertices at the same places, so no seam opens)
    tread_v = []
    for i, t in enumerate(tgt):
        m = up & (C[:, 0] > tr[i][0] + 0.001) & (C[:, 0] < tr[i][1] - 0.001) & (C[:, 1] > STAIRS_Y[0]) & (C[:, 1] < STAIRS_Y[1]) & (np.abs(C[:, 2] - t) < 0.005)
        v = K.with_twins(np.unique(T[m]), grp)
        P[v, 2] = t
        tread_v.append(v)
    # (the edge beams' tops, the outer 0.035 units each side, stand up to 0.0115 proud of the planks: they go too)
    edge = np.abs(C[:, 1] - y_mid) > 0.5 * (y_p - y_m) - 0.035
    m = (up & (C[:, 0] > x_land + 0.003) & (C[:, 0] < x_far - 0.003) & (C[:, 1] > y_m + 0.003) & (C[:, 1] < y_p - 0.003)
         & (C[:, 2] - c > -0.008) & (C[:, 2] - c < np.where(edge, 0.0115, 0.008)))
    v = K.with_twins(np.unique(T[m]), grp)
    moved = P[v, 2] - c
    big = np.abs(moved) > 0.004
    P[v, 2] = c - DECK_SINK / S          # under the deck boards (step 7b), which are the deck's visible top
    K.set_coords(ob, P)
    print("DOCK deck flattened: %d vertices, moved up to %.1f mm (p95 %.1f mm); %d moved over 28 mm, at x %s y %s, mean %+.1f mm"
          % (len(v), 1000 * S * np.abs(moved).max(), 1000 * S * np.percentile(np.abs(moved), 95), big.sum(),
             np.round(np.percentile(P[v[big], 0], [0, 50, 100]), 3) if big.any() else "-",
             np.round(np.percentile(P[v[big], 1], [0, 50, 100]), 3) if big.any() else "-", 1000 * S * moved[big].mean() if big.any() else 0))
    # parts' vertices (for their collision hulls), picked before the move
    parts = {}
    for nm, bx in list(ABOVE.items()) + list(BELOW.items()):
        idx = np.nonzero(in_box(P, bx, c))[0]
        assert len(idx) >= 8, (nm, len(idx))
        if nm in ABOVE:
            # a part's box also takes in bits of the edge beams beside it: of its vertices less than 84 mm over the
            # deck it keeps only those inside its body's footprint (its vertices higher than that), 1 cm round
            body = idx[P[idx, 2] > c + BODY_Z]
            if len(body) >= 8:
                lo, hi = P[body, :2].min(0) - 0.01 / S, P[body, :2].max(0) + 0.01 / S
                idx = idx[(P[idx, 2] > c + BODY_Z) | np.all((P[idx, :2] >= lo) & (P[idx, :2] <= hi), axis=1)]
        parts[nm] = idx
    # kerb lines (the mooring posts' middles, each side) and the coil's face, in units
    line_p = float(np.median([np.median(P[parts[n], 1]) for n in ("bollard.2", "bollard.3", "bollard.4", "lamp-post")]))
    line_m = float(np.median([np.median(P[parts[n], 1]) for n in ("bollard.1", "bollard.5")]))
    start_p = float(np.median(P[parts["bollard.2"], 0]))
    start_m = float(np.median(P[parts["bollard.1"], 0]))
    # 5b. the rest of Tripo's deck top under the boards (the planks' crack edges and the grooves' sides, the edge
    # beams' sloping inner edges and a few lone spikes, which the flatten above leaves, up to 135 mm over the deck's
    # plane) goes down to the flattened level too, from the land edge to the far end and from one kerb's middle to
    # the other's, so none of it shows through the boards; what stands on the deck (the parts above) keeps its own
    hwu = RAIL_W / 2 / S
    keep = np.zeros(len(P), dtype=bool)
    keep[np.concatenate([parts[n] for n in ABOVE])] = True
    zone = (P[:, 0] > x_land - 0.001) & (P[:, 0] < x_far + 0.001) & (P[:, 1] > line_m) & (P[:, 1] < line_p) & ~keep
    low = zone & (P[:, 2] > c - DECK_SINK / S) & (P[:, 2] < c + 0.02)
    # and under the kerbs' outer halves only what stands less than 14 mm over the deck (higher, it is the edge
    # beams' tops beside the kerbs, which stay as drawn)
    low |= ((P[:, 0] > x_land - 0.001) & (P[:, 0] < x_far + 0.001) & (P[:, 1] > line_m - hwu) & (P[:, 1] < line_p + hwu)
            & ~keep & (P[:, 2] > c - DECK_SINK / S) & (P[:, 2] < c + 0.002))
    hiv = low & (P[:, 2] > c + BODY_Z)
    print("DOCK deck: %d more vertices under the boards, from up to %.1f mm over the deck (%d from over 14 mm, %d "
          "from over 84 mm, at x %s y %s units)" % (
              low.sum(), 1000 * S * (P[low, 2].max() - c), (low & (P[:, 2] > c + 0.002)).sum(), hiv.sum(),
              np.round(P[hiv, 0], 3).tolist(), np.round(P[hiv, 1], 3).tolist()))
    P[low, 2] = c - DECK_SINK / S
    K.set_coords(ob, P)
    # 6. to metres: pivot (x_front, y_mid, z_g) at the origin, scale S, the dock along Blender -Y (glTF +Z)
    M = Matrix.Rotation(-math.pi / 2, 4, "Z") @ Matrix.Scale(S, 4) @ Matrix.Translation((-x_front, -y_mid, -z_g))
    ob.data.transform(M)

    def bx(xa):              # Tripo x (along the dock) -> Blender y
        return -S * (xa - x_front)

    def by(ya):              # Tripo y (across) -> Blender x
        return S * (ya - y_mid)
    Dm = S * D
    tex = K.shrink_textures([ob], TEX_PX, "dock")
    P = K.coords(ob)
    root = K.root("dock")
    K.parent_keep(ob, root)
    # 7. the low rails: kerbs of weathered planks, tinted to the dock's edge beams (sampled under the deck's top)
    R = K.Rays(ob)
    arr = K.image_array(K.base_image(ob))
    samples = []
    for yy in np.linspace(bx(-0.30), bx(0.10), 24):
        for sx in (-1, 1):
            h = R.hit((sx * 3.0, yy, Dm - 0.07), (-sx, 0, 0))
            if h is not None and abs(abs(h[0][0]) - abs(by(y_p if sx > 0 else y_m))) < 0.06:
                samples.append(K.sample(arr, R.uv(h[2], h[0]))[:3])
    beam_lin = K.srgb_to_linear(np.median(np.array(samples), axis=0))
    base, arm, nor, gain = K.tinted_wood("dock_kerb", beam_lin)
    print("DOCK kerb colour: edge beams %s (linear, %d samples), gain %s" % (beam_lin.round(3), len(samples), gain.round(3)))
    wood = K.pbr_mat("dock.kerb", base, arm, nor)
    hw = RAIL_W / 2
    y_land_p, y_land_m, y_far = bx(start_p), bx(start_m), bx(x_far)
    kerbs = {
        "dock.rail.1": ((by(line_p) - hw, y_far, Dm), (by(line_p) + hw, y_land_p, Dm + RAIL_H), 1),
        "dock.rail.2": ((by(line_m) - hw, y_far, Dm), (by(line_m) + hw, y_land_m, Dm + RAIL_H), 1),
        "dock.rail.3": ((by(line_m), y_far, Dm), (by(COIL_Y0), y_far + RAIL_W, Dm + RAIL_H), 0),
    }
    col_names = []
    for nm, (mn, mx, ax) in kerbs.items():
        kb = K.box(nm, mn, mx, wood)
        K.beam_uv(kb, ax, tile=1.2, offset=(0.13 * len(col_names), 0.31))
        K.parent_keep(kb, root)
        col_names.append(K.collision_box(nm + ".collision", mn, mx, root).name)
    # 7b. the deck's walkable top: boards between the kerbs, from the land edge to the far kerb, their top on the
    # deck's plane, of the same weathered planks tinted to Tripo's deck (sampled on it), so the walkable deck
    # is one flat visible surface with its collision on it (Tripo's planks have gaps and grooves to the beams under)
    samples = []
    for xx in np.linspace(by(line_m) + hw + 0.1, by(line_p) - hw - 0.1, 9):
        for yy in np.linspace(bx(x_land) - 0.3, y_far + RAIL_W + 0.3, 21):
            h = R.hit((xx, yy, Dm + 2.0), (0, 0, -1))
            if h is not None and abs(h[0][2] - (Dm - DECK_SINK)) < 0.002:
                samples.append(K.sample(arr, R.uv(h[2], h[0]))[:3])
    deck_lin = K.srgb_to_linear(np.median(np.array(samples), axis=0))
    dbase, darm, dnor, dgain = K.tinted_wood("dock_deck", deck_lin)
    print("DOCK deck colour: %s (linear, %d samples), gain %s" % (deck_lin.round(3), len(samples), dgain.round(3)))
    deck_mn = (by(line_m) + hw, y_far + RAIL_W, Dm - DECK_T)
    deck_mx = (by(line_p) - hw, bx(x_land), Dm)
    boards = K.box("dock.deck-boards", deck_mn, deck_mx, K.pbr_mat("dock.deck", dbase, darm, dnor))
    K.beam_uv(boards, 0, tile=BOARD_TILE)
    K.parent_keep(boards, root)
    # 8. collision: the deck (under the boards, their footprint), the steps, then hulls of the parts
    col_names.insert(0, K.collision_box("dock.deck.collision", (deck_mn[0], deck_mn[1], Dm - 0.15), deck_mx, root).name)
    steps = []
    P = K.coords(ob)
    # each tread's collision: a solid step under the clear part of the tread's flattened top, measured with rays
    # (the largest quadrilateral that fits, since Tripo's treads stand a few degrees off square, stopping where the
    # riser behind it, the nosing in front and the stringers beside it rise or fall more than 1.5 mm from the top)
    R = K.Rays(ob)
    xs_in, polys = [], []
    for i, t in enumerate(tgt):
        top = S * (t - z_g)
        q = P[tread_v[i]]
        assert np.abs(q[:, 2] - top).max() < 1e-4, (i, np.abs(q[:, 2] - top).max())
        poly = tread_poly(R, q, top)
        polys.append(poly)
        xa, xb = poly[0][0], poly[1][0]
        xs_in.append((xa, xb))
        pts = [(x, y, zz) for x, y in poly for zz in (0.0, top)]
        cn = "dock.stair.%d.collision" % (i + 1)
        col_names.append(K.collision(K.convex_hull(cn, pts), cn, root).name)
        steps.append({"top_m": round(top, 4), "from_land_m": [round(float(-max(p[1] for p in poly)), 4), round(float(-min(p[1] for p in poly)), 4)],
                      "x_m": [round(float(xa), 4), round(float(xb), 4)]})
    # the stairs' two stringers (the side beams the treads sit between, rising to the deck's edge beam) and the
    # lowest tread's ends, which reach out over the stringers' feet: solids from the ground up to the highest visible
    # points (rays down, every 1 cm) beside the treads' collision, cut into strips STRINGER_BAND long along the
    # stairs so each hull follows the slope, and cut at the lowest tread's back edge: landward of it, beyond the
    # lowest tread's ends; deckward of it, beyond the upper treads' ends. Each piece is the hull of points inside
    # half-spaces that leave every tread's collision top clear. The upper treads' tops where they reach past their
    # collision (strips 2 to 4 cm wide at their ends) are left out, so the hulls don't bridge from them down to the
    # stringers. Numbered from the land end.
    y_top = bx(x_land)
    (x0b, y0b), (x1b, y1b) = polys[0][0], polys[0][1]          # the lowest tread's back edge (deckward: lower y)
    a_in, b_in = [a for a, _ in xs_in], [b for _, b in xs_in]
    upper_tops = [S * (t - z_g) for t in tgt[1:]]
    samples = {"L": [], "R": []}
    for x in np.arange(by(STAIRS_Y[0]) + 0.005, by(STAIRS_Y[1]), 0.01):
        for y in np.arange(y_top + 0.007, 0.05, 0.01):
            landward = y >= y0b + (y1b - y0b) * (x - x0b) / (x1b - x0b)
            if x < (a_in[0] if landward else min(a_in[1:])):
                side = "L"
            elif x > (b_in[0] if landward else max(b_in[1:])):
                side = "R"
            else:
                continue
            h = R.hit((x, y, Dm + 0.05), (0, 0, -1))
            if h is None or not (0.01 < h[0][2] < Dm - 0.002):
                continue
            if any(abs(h[0][2] - t) <= 0.0015 for t in upper_tops):
                continue
            samples[side].append((x, y, float(h[0][2]), landward))
    n_str = {}
    for side in ("L", "R"):
        Q = np.array(samples[side])
        k = 0
        for y1 in np.arange(0.05, y_top - STRINGER_BAND, -STRINGER_BAND):
            for landward in (True, False):
                m = (Q[:, 1] <= y1) & (Q[:, 1] > y1 - STRINGER_BAND - 0.0001) & ((Q[:, 3] > 0.5) == landward)
                if m.sum() < 4 or np.ptp(Q[m, 0]) < 0.005 or np.ptp(Q[m, 1]) < 0.005:
                    continue
                k += 1
                cn = "dock.stringer.%s.%d.collision" % (side, k)
                pts = [(a, b, c) for a, b, c, _ in Q[m]] + [(a, b, 0.0) for a, b, _, _ in Q[m]]
                col_names.append(K.collision(K.convex_hull(cn, pts), cn, root).name)
        n_str[side] = k
    print("DOCK stringer pieces: %s" % n_str)
    for nm, idx in parts.items():
        cn = "dock.%s.collision" % nm
        col_names.append(K.collision(K.convex_hull(cn, [tuple(p) for p in P[idx]]), cn, root).name)
    # 9. the barrel's spot: between the kerbs, near the land end, facing the stairs (Blender +Y)
    spot = (by(0.5 * (line_p + line_m)), bx(x_land) - BARREL_FROM_LAND, Dm)
    clear = (by(line_p) - hw - spot[0], spot[0] - (by(line_m) + hw))
    K.marker("spot.barrel", spot, root, rot=Matrix.Rotation(math.pi, 3, "Z"), extras={
        "what": "where the barrel stands, on the deck near the land end; its +Z faces the land end (the stairs)",
        "clear_of_rails_m": [round(clear[0], 3), round(clear[1], 3)]})
    solids = [n for n in col_names if any(n == "dock.%s.collision" % s for s in SOLID_NAMES) or n.startswith(("dock.bollard", "dock.stringer"))]
    root["pivot"] = "the middle of the land end on the ground (the stairs' foot); the dock reaches out along +Z"
    root["deck_top_y_m"] = round(Dm, 4)
    root["deck_m"] = {"width": round(S * (y_p - y_m), 4), "from_land": [round(-bx(x_land), 4), round(-y_far, 4)],
                      "walkable_boards": {"x": [round(deck_mn[0], 4), round(deck_mx[0], 4)],
                                          "from_land": [round(-deck_mx[1], 4), round(-deck_mn[1], 4)],
                                          "what": "dock.deck-boards: the deck's walkable top between the kerbs, its "
                                                  "collision dock.deck.collision under the same footprint"}}
    root["stairs"] = {"rises_m": [round(Dm / N_RISES, 4)] * N_RISES, "treads": steps, "width_m": round(S * (STAIRS_Y[1] - STAIRS_Y[0]), 4)}
    root["rails"] = {"height_m": RAIL_H, "width_m": RAIL_W, "nodes": ["dock.rail.1", "dock.rail.2", "dock.rail.3"],
                     "what": "low timber kerbs along both sides and across the far end; they keep the barrel on the dock "
                             "and the player can step over them (step-up 0.3 m); the land end is open for the stairs"}
    root["collision_nodes"] = col_names
    root["collision_groups"] = {"walkable": ["dock.deck.collision"] + ["dock.stair.%d.collision" % (i + 1) for i in range(3)],
                                "rails": ["dock.rail.%d.collision" % (i + 1) for i in range(3)],
                                "crane": ["dock.crane.collision", "dock.crane-arm.collision", "dock.crane-handle.collision"],
                                "solids_on_deck": solids,
                                "under_deck": ["dock.pier.%d.collision" % (i + 1) for i in range(3)]}
    root["source"] = ("Tripo (art/3d/source/tripo/props/dock, low model), squared, levelled, scaled %.1f x, stairs re-spaced, "
                      "rope railing's ropes taken out, kerbs added" % S)
    out = os.path.join(K.OUT, "dock")
    K.export_glb(os.path.join(out, "dock.glb"), root)
    K.save_blend(os.path.join(out, "dock.blend"))
    # (checks.py measures every walkable collision top against the visible surface, from the exported file)
    print("DOCK spot.barrel %s, clear of the kerbs %.3f / %.3f m" % (np.round(spot, 4), clear[0], clear[1]))
    P = K.coords(ob)
    print("DOCK_DONE bbox", P.min(0).round(3), P.max(0).round(3), "deck top %.4f m" % Dm, "textures", tex)


if __name__ == "__main__":
    build()
