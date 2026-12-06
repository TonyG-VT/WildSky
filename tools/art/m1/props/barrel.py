"""The barrel Nugget hides in, from its Tripo source (art/3d/source/tripo/props/barrel, the low model): an old
open-topped oak barrel with iron hoops and a rope looped round its middle.

What the script changes:
  - stands it upright (Tripo left its axis 9.7 degrees off) with its rope loop facing the front (glTF +Z), its
    pivot at the middle of its foot;
  - scales it to 0.95 m tall (S = 0.95 / its height), so the Skywright's push lands on its side: her push clip
    plants both palms 0.82 m up on an upright surface (art/3d/characters/README.md), 13 cm under the rim;
  - deepens its cavity. Tripo made it nearly solid, with a floor 0.19 m under the rim; the floor goes down to
    0.47 m under the rim and the inner wall stretches down with it, widening to follow the staves' bulge with
    the rim's wall thickness, so the largest Gearling (0.40 m tall, 0.36 m wide) fits inside below the rim.
Collision (it moves in play, pushed and tipped over, so it is a set of convex pieces, each its own node): the
bottom up to the cavity's floor (barrel.bottom.collision) and twelve wall pieces from the floor to the rim
(barrel.wall.01.collision to .12), so the cavity stays open.
Marker: spot.inside, the middle of the cavity's floor.

Run: Blender -b --factory-startup --python tools/art/m1/props/barrel.py
"""
import math
import os
import sys

import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import propkit as K  # noqa: E402

AXIS = (0.1677, 0.0023, 0.9858)  # measured: the staves' axis in the Tripo frame (the normal scatter's least direction)
H = 0.95
CAVITY_DEPTH = 0.47
N_WALL = 12
TEX_PX = 2048


def tri_data(ob):
    me = ob.data
    me.calc_loop_triangles()
    T = np.array([t.vertices[:] for t in me.loop_triangles], dtype=np.int64)
    N = np.array([t.normal[:] for t in me.loop_triangles])
    return T, N


def build():
    K.reset()
    ob = K.import_tripo("barrel", "barrel.wood")
    q = Vector(AXIS).normalized().rotation_difference(Vector((0, 0, 1)))
    ob.data.transform(q.to_matrix().to_4x4())
    P = K.coords(ob)
    ob.data.transform(Matrix.Translation((0, 0, -P[:, 2].min())))
    R = K.Rays(ob)
    P = K.coords(ob)
    h0 = P[:, 2].max()
    # which end is open: the ray down the middle stops on the cavity's floor well above the foot
    zf = R.hit((float(np.median(P[:, 0])), float(np.median(P[:, 1])), 3.0), (0, 0, -1))[0][2]
    assert 0.6 * h0 < zf < 0.9 * h0, (zf, h0)
    T, N = tri_data(ob)
    C = P[T].mean(1)
    # the cavity's centre: a circle through its inner wall (faces above the floor, facing the axis)
    c0 = np.median(P[:, :2], axis=0)
    rad = C[:, :2] - c0
    rr = np.linalg.norm(rad, axis=1)
    inward = np.einsum("ij,ij->i", N[:, :2], rad) / np.maximum(rr, 1e-9) < -0.5
    wall = (C[:, 2] > zf) & (C[:, 2] < h0 - 0.02) & inward & (rr < 0.36)
    wv = np.unique(T[wall])
    x, y = P[wv, 0], P[wv, 1]
    sol = np.linalg.lstsq(np.c_[2 * x, 2 * y, np.ones(len(x))], x * x + y * y, rcond=None)[0]
    cx, cy = sol[0], sol[1]
    r_in = math.sqrt(sol[2] + cx * cx + cy * cy)
    # turn the rope loop (the farthest part out, round the middle) to the front, -Y in Blender
    mid = (P[:, 2] > 0.3 * h0) & (P[:, 2] < 0.75 * h0)
    far = np.argmax(np.hypot(P[mid, 0] - cx, P[mid, 1] - cy))
    a_loop = math.atan2(P[mid][far, 1] - cy, P[mid][far, 0] - cx)
    turn = -math.pi / 2 - a_loop
    S = H / h0
    ob.data.transform(Matrix.Scale(S, 4) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Translation((-cx, -cy, 0)))
    P = K.coords(ob)
    T, N = tri_data(ob)
    C = P[T].mean(1)
    zf, r_in = zf * S, r_in * S
    rr = np.hypot(C[:, 0], C[:, 1])
    # the staves' profile r(z): the inner tenth of the outward faces per height band (leaves out hoops and rope)
    outward = np.einsum("ij,ij->i", N[:, :2], C[:, :2]) / np.maximum(rr, 1e-9) > 0.8
    zs, rs = [], []
    for z0 in np.arange(0.0, H, 0.05):
        m = outward & (C[:, 2] >= z0) & (C[:, 2] < z0 + 0.05)
        if m.sum() > 5:
            zs.append(z0 + 0.025)
            rs.append(np.percentile(rr[m], 10))
    prof = np.polyfit(zs, rs, 2)

    def r_out(z):
        return np.polyval(prof, z)
    z_keep = H - 0.015 * S                      # the rim's top and the ring under it stay put
    thick = r_out(z_keep) - r_in
    z_floor = H - CAVITY_DEPTH
    # anything already inside the body where the cavity will go would show
    inside = (rr < r_in - 0.02) & (C[:, 2] > z_floor - 0.01) & (C[:, 2] < zf - 0.01)
    assert inside.sum() == 0, inside.sum()
    # 3. deepen: the floor and the inner wall (faces over the old floor facing the axis or up, inside the rim)
    up = N[:, 2] > 0.8
    facing_in = np.einsum("ij,ij->i", N[:, :2], C[:, :2]) / np.maximum(rr, 1e-9) < -0.3
    cav = (((C[:, 2] > zf - 0.01) & (C[:, 2] < z_keep) & (rr < r_in + 0.02) & facing_in)
           | (up & (np.abs(C[:, 2] - zf) < 0.01) & (rr < r_in + 0.02)))
    grp = K.twins(P)                    # (with the vertices at the same places, so no seam opens)
    cv = K.with_twins(np.unique(T[cav]), grp)
    cv = cv[P[cv, 2] < z_keep]
    z = P[cv, 2]
    znew = z_floor + (z - zf) * (z_keep - z_floor) / (z_keep - zf)
    znew = np.maximum(znew, z_floor)
    # the old floor's own vertices (Tripo's floor is flat only to about 1 mm, which the stretch above would make
    # 2.6 mm) go exactly onto the new floor, so the floor a Gearling stands on is flat
    flo = K.with_twins(np.unique(T[up & (np.abs(C[:, 2] - zf) < 0.01) & (rr < r_in + 0.02)]), grp)
    znew[np.isin(cv, flo)] = z_floor
    k = (r_out(znew) - thick) / r_in
    P[cv, 0] *= k
    P[cv, 1] *= k
    P[cv, 2] = znew
    K.set_coords(ob, P)
    print("BARREL scale %.4f height %.3f old floor %.3f new floor %.3f inner r at rim %.3f, at floor %.3f, wall %.3f; moved %d vertices"
          % (S, H, zf, z_floor, r_in, r_out(z_floor) - thick, thick, len(cv)))
    tex = K.shrink_textures([ob], TEX_PX, "barrel")
    root = K.root("barrel", extras={
        "pivot": "the middle of the barrel's foot; its rope loop faces +Z",
        "height_m": H, "cavity": {"floor_y_m": round(z_floor, 4), "depth_m": CAVITY_DEPTH, "radius_at_rim_m": round(r_in, 4),
                                   "radius_at_floor_m": round(float(r_out(z_floor) - thick), 4),
                                   "fits": "the largest Gearling, 0.40 m tall and 0.36 m wide, below the rim"},
        "stave_radius_m": {"foot": round(float(r_out(0.0)), 4), "widest": round(float(max(r_out(z) for z in np.linspace(0, H, 50))), 4),
                           "rim": round(float(r_out(H)), 4)},
        "push": "the Skywright's push plants her palms 0.82 m up on an upright surface 0.309 m in front of her origin",
        "source": "Tripo (art/3d/source/tripo/props/barrel, low model), stood upright, scaled %.4f x, cavity deepened" % S})
    K.parent_keep(ob, root)
    K.marker("spot.inside", (0, 0, z_floor), root, extras={"what": "the middle of the cavity's floor, where a Gearling inside stands"})
    # 4. collision: the bottom (a frustum up to the floor) and the wall pieces from the floor to the rim
    names = []
    segs = 32
    ring = lambda z, r: [(r * math.cos(2 * math.pi * i / segs), r * math.sin(2 * math.pi * i / segs), z) for i in range(segs)]
    circ = 1 / math.cos(math.pi / segs)
    bot = K.convex_hull("barrel.bottom.collision", ring(0.0, r_out(0.0) * circ) + ring(z_floor, r_out(z_floor) * circ))
    names.append(K.collision(bot, "barrel.bottom.collision", root).name)
    zmid = float(np.clip(-prof[1] / (2 * prof[0]), z_floor, H))
    for kk in range(N_WALL):
        pts = []
        for a in (2 * math.pi * kk / N_WALL, 2 * math.pi * (kk + 1) / N_WALL):
            ca, sa = math.cos(a), math.sin(a)
            for zz in (z_floor, zmid, H):
                ro = r_out(zz) / math.cos(math.pi / N_WALL)
                pts.append((ro * ca, ro * sa, zz))
            for zz, ri in ((z_floor, r_out(z_floor) - thick), (H, r_in)):
                pts.append((ri * ca, ri * sa, zz))
        nm = "barrel.wall.%02d.collision" % (kk + 1)
        names.append(K.collision(K.convex_hull(nm, pts), nm, root).name)
    root["collision_nodes"] = names
    out = os.path.join(K.OUT, "barrel")
    K.export_glb(os.path.join(out, "barrel.glb"), root)
    K.save_blend(os.path.join(out, "barrel.blend"))
    P = K.coords(ob)
    print("BARREL_DONE bbox", P.min(0).round(3), P.max(0).round(3), "textures", tex)


if __name__ == "__main__":
    build()
