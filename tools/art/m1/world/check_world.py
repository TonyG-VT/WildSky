"""Checks the M1 world assets against the lead's brief and the kit (0.12.0), and writes the results into world.json.

From aetherwild/, after build_world.py:
  /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 -I tools/art/m1/world/check_world.py

It reads only the .glb files (what the teams get), with layout.py for the plan's numbers and zones, runs the Khronos
glTF validator through node (validate.mjs) and stores every result under "checks" in world.json. Exit code 1 when a
check fails. The nodes the props bring are checked against the props job's own .glb files (prop_nodes.py); the
whole assembled piece, props and all, is checked by assemble.py.
"""
import json
import math
import os
import subprocess
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import glbio  # noqa: E402
import layout as L  # noqa: E402
import prop_nodes  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = os.path.join(REPO, "art", "3d", "m1", "world")
NODE_BIN = os.path.expanduser("~/.local/share/fnm/aliases/default/bin")
ROOST_FRAME_GLB = os.path.join(REPO, "art", "3d", "m1", "props", "roost-frame", "roost-frame.glb")

# kit 0.12.0, layout.anchors (anchor.far.1 and the rest as placed) and layout.placing
SPEC_ANCHORS = ["anchor.player_start", "anchor.collision_post", "anchor.roost", "anchor.rafi", "anchor.chalk_board",
                "anchor.trellis_bottom", "anchor.trellis_top", "anchor.yard_gate", "anchor.gearling.04",
                "anchor.gearling.05", "anchor.barrel", "anchor.gearling.07", "anchor.gearling.08", "anchor.gearling.09",
                "anchor.gearling.10", "anchor.bank", "anchor.edge_walk_start", "anchor.edge_walk_end", "anchor.islet",
                "anchor.sun", "anchor.wind", "anchor.far.1", "anchor.grass_near", "anchor.grass_far"]
FROM_PROPS = set(prop_nodes.NAMES)          # place.trellis, place.barrel and seven anchors, from the props' markers
PLACES = ["place.roost-frame", "place.chalk-board", "place.bakery", "place.trellis", "place.barrel", "place.dock",
          "place.collision-post", "place.islet"]
WALL_CLEAR_M = 1.3 + 1.0 + 0.2              # the mantle's top reach, plus the jump, plus 0.2 m (the lead's assembly brief)

RESULTS = []


def check(what, ok, detail=None):
    RESULTS.append({"what": what, "ok": bool(ok), "detail": detail})
    print(("PASS  " if ok else "FAIL  ") + what + ("" if detail is None else f"  {json.dumps(detail)}"), flush=True)
    return ok


def r(v, n=3):
    if isinstance(v, (list, tuple, np.ndarray)):
        return [r(x, n) for x in v]
    return round(float(v), n)


# ------------------------------------------------------------------------------------------------------------
# Reading
# ------------------------------------------------------------------------------------------------------------

class Glb:
    def __init__(self, name):
        self.path = os.path.join(OUT, name)
        self.js, self.bin = glbio.read_glb(self.path)
        self.mats, _ = glbio.world_matrices(self.js)
        self.names = glbio.by_name(self.js)

    def node(self, name):
        return self.js["nodes"][self.names[name]]

    def matrix(self, name):
        return self.mats[self.names[name]]

    def pos(self, name):
        return self.matrix(name)[:3, 3].copy()

    def mesh(self, name):
        i = self.names[name]
        return glbio.mesh_triangles(self.js, self.bin, self.js["nodes"][i]["mesh"], self.mats[i])

    def attribute(self, name, attr):
        i = self.names[name]
        out = []
        for prim in self.js["meshes"][self.js["nodes"][i]["mesh"]]["primitives"]:
            out.append(glbio.accessor(self.js, self.bin, prim["attributes"][attr]) if attr in prim["attributes"] else None)
        return out


def weld(P, T, q=1e-5):
    """Shared vertices by position (the exporter may split them)."""
    key = np.round(P / q).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return P[first], inv.reshape(-1)[T]


def closed_info(P, T):
    Pw, Tw = weld(P, T)
    e = np.concatenate([Tw[:, [0, 1]], Tw[:, [1, 2]], Tw[:, [2, 0]]])
    d = {}
    for a, b in e.tolist():
        d[(a, b)] = d.get((a, b), 0) + 1
    dup = sum(1 for c in d.values() if c > 1)
    open_ = sum(1 for (a, b) in d if (b, a) not in d)
    # shells: connected components over shared vertices
    parent = list(range(len(Pw)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for a, b, c in Tw.tolist():
        ra, rb, rc = find(a), find(b), find(c)
        parent[rb] = ra
        parent[find(rc)] = ra
    shells = len({find(v) for v in np.unique(Tw)})
    a, b, c = Pw[Tw[:, 0]], Pw[Tw[:, 1]], Pw[Tw[:, 2]]
    vol = float(np.einsum("ij,ij->i", a, np.cross(b, c)).sum() / 6.0)
    area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
    return {"triangles": int(len(T)), "shells": shells, "edges_without_opposite": open_, "repeated_directed_edges": dup,
            "volume_m3": round(vol, 3), "degenerate_triangles": int((area < 1e-10).sum())}


class TriLocator:
    """Finds the triangles of an up-facing surface under points (x, z), through a grid of 1 m cells."""

    def __init__(self, P, T, mat=None, cell=1.0):
        self.P, self.T, self.cell = P, T, cell
        self.mat = mat
        a, b, c = P[T[:, 0]][:, [0, 2]], P[T[:, 1]][:, [0, 2]], P[T[:, 2]][:, [0, 2]]
        self.a, self.v0, self.v1 = a, c - a, b - a
        self.d00 = (self.v0 * self.v0).sum(1)
        self.d01 = (self.v0 * self.v1).sum(1)
        self.d11 = (self.v1 * self.v1).sum(1)
        self.den = self.d00 * self.d11 - self.d01 * self.d01
        lo = np.floor(np.minimum(np.minimum(a, b), c) / cell).astype(int)
        hi = np.floor(np.maximum(np.maximum(a, b), c) / cell).astype(int)
        grid = {}
        for t in range(len(T)):
            for ix in range(lo[t, 0], hi[t, 0] + 1):
                for iz in range(lo[t, 1], hi[t, 1] + 1):
                    grid.setdefault((ix, iz), []).append(t)
        self.grid = {k: np.array(v) for k, v in grid.items()}

    def find(self, x, z, tol=1e-7):
        cand = self.grid.get((int(math.floor(x / self.cell)), int(math.floor(z / self.cell))))
        if cand is None:
            return None
        v2 = np.array([x, z]) - self.a[cand]
        d20 = (v2 * self.v0[cand]).sum(1)
        d21 = (v2 * self.v1[cand]).sum(1)
        u = (self.d11[cand] * d20 - self.d01[cand] * d21) / self.den[cand]
        v = (self.d00[cand] * d21 - self.d01[cand] * d20) / self.den[cand]
        ok = np.nonzero((u >= -tol) & (v >= -tol) & (u + v <= 1 + tol))[0]
        if not len(ok):
            return None
        k = ok[0]
        t = cand[k]
        y = (self.P[self.T[t, 0], 1] * (1 - u[k] - v[k]) + self.P[self.T[t, 1], 1] * v[k] + self.P[self.T[t, 2], 1] * u[k])
        return t, float(y)

    def height(self, x, z, tol=1e-7):
        f = self.find(x, z, tol)
        return None if f is None else f[1]

    def top(self, x, z, tol=1e-7):
        """The highest of the triangles over (x, z) (find gives the first one)."""
        cand = self.grid.get((int(math.floor(x / self.cell)), int(math.floor(z / self.cell))))
        if cand is None:
            return None
        v2 = np.array([x, z]) - self.a[cand]
        d20 = (v2 * self.v0[cand]).sum(1)
        d21 = (v2 * self.v1[cand]).sum(1)
        u = (self.d11[cand] * d20 - self.d01[cand] * d21) / self.den[cand]
        v = (self.d00[cand] * d21 - self.d01[cand] * d20) / self.den[cand]
        ok = np.nonzero((u >= -tol) & (v >= -tol) & (u + v <= 1 + tol))[0]
        if not len(ok):
            return None
        t = cand[ok]
        y = (self.P[self.T[t, 0], 1] * (1 - u[ok] - v[ok]) + self.P[self.T[t, 1], 1] * v[ok] + self.P[self.T[t, 2], 1] * u[ok])
        return float(y.max())


def up_faces(P, T, min_ny=0.05):
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    n /= np.maximum(np.linalg.norm(n, axis=1), 1e-12)[:, None]
    return T[n[:, 1] > min_ny], n[n[:, 1] > min_ny]


def slope_deg(n):
    return np.degrees(np.arccos(np.clip(n[:, 1], -1, 1)))


def yaw_of(m):
    return glbio.yaw_deg(m)


def horiz(a, b):
    return float(math.hypot(a[0] - b[0], a[2] - b[2]))


# ------------------------------------------------------------------------------------------------------------
# The checks
# ------------------------------------------------------------------------------------------------------------

def main():
    files = ["haven-ground.glb", "haven-ground.blend", "islet.glb", "islet.blend", "far-islands.glb", "far-islands.blend", "world.json"]
    missing = [f for f in files if not os.path.exists(os.path.join(OUT, f))]
    check("every output file is there", not missing, {"missing": missing})
    g = Glb("haven-ground.glb")
    isl = Glb("islet.glb")
    far = Glb("far-islands.glb")

    # --- nodes -------------------------------------------------------------------------------------------
    want = SPEC_ANCHORS + ["anchor.far.2", "anchor.far.3", "anchor.far.4"]
    have = set(g.names)
    counts = {}
    for n in g.js["nodes"]:
        counts[n.get("name")] = counts.get(n.get("name"), 0) + 1
    check("every spec anchor (layout.anchors, with anchor.far.1 to .4) is a node in haven-ground.glb, once, with exactly its name",
          all(counts.get(a) == 1 for a in want),
          {"missing": [a for a in want if a not in have], "repeated": [a for a in want if counts.get(a, 0) > 1], "count": len(want)})
    extra_places = sorted(n for n in have if n.startswith("place.") and n not in PLACES)
    check("the placement nodes (layout.placing) are there, once each, and no others",
          all(counts.get(p) == 1 for p in PLACES) and not extra_places,
          {"missing": [p for p in PLACES if p not in have], "extra": extra_places, "count": len(PLACES)})
    extra_anchors = sorted(n for n in have if n.startswith("anchor.") and n not in want)
    check("no other anchor nodes", not extra_anchors, extra_anchors)
    # the nodes the props bring: place node x the prop's marker, from the props job's files
    composed = prop_nodes.compose({p: g.matrix(p) for p in ("place.bakery", "place.dock", "place.chalk-board")})
    errs = {}
    for name, a in composed.items():
        m = g.matrix(name)
        errs[name] = {"position_mm": r(1000 * np.linalg.norm(m[:3, 3] - a["matrix"][:3, 3]), 4),
                      "rotation": r(np.abs(m[:3, :3] - a["matrix"][:3, :3]).max(), 7), "from": a["source"]}
    check("the nine nodes the props bring sit where the props put them: place node x the prop's marker, within 0.01 mm and 1e-5 in rotation",
          all(e["position_mm"] <= 0.01 and e["rotation"] <= 1e-5 for e in errs.values()), errs)
    empties = [n for n in want + PLACES if "mesh" in g.node(n) or g.node(n).get("children")]
    check("anchors and placement nodes are empty nodes (no mesh, no children)", not empties, empties)
    roots = g.js["scenes"][0]["nodes"]
    check("haven-ground.glb has one root node, haven-ground, at the origin with no rotation",
          len(roots) == 1 and g.js["nodes"][roots[0]].get("name") == "haven-ground" and np.allclose(g.mats[roots[0]], np.eye(4)),
          [g.js["nodes"][i].get("name") for i in roots])
    cols = sorted(n for n in have if n.endswith(".collision"))
    check("collision nodes in haven-ground.glb are haven-ground.collision and wall.collision", cols == ["haven-ground.collision", "wall.collision"], cols)

    A = {n: g.pos(n) for n in want + PLACES}
    Y = {n: yaw_of(g.matrix(n)) for n in want + PLACES}
    Z = {n: g.matrix(n)[:3, 2] / np.linalg.norm(g.matrix(n)[:3, 2]) for n in want + PLACES}

    # --- the plan ---------------------------------------------------------------------------------------
    O = np.zeros(3)
    check("anchor.roost and place.roost-frame are at the origin, facing +Z",
          np.allclose(A["anchor.roost"], 0, atol=1e-6) and np.allclose(A["place.roost-frame"], 0, atol=1e-6)
          and abs(Y["anchor.roost"]) < 1e-3 and abs(Y["place.roost-frame"]) < 1e-3)
    ps = A["anchor.player_start"]
    check("the player's start is about 12 m in front of the roost (+Z), facing it (-Z)",
          abs(ps[2] - 12) < 1.0 and abs(ps[0]) < 0.5 and abs(abs(Y["anchor.player_start"]) - 180) < 1,
          {"position": r(ps), "yaw_deg": r(Y["anchor.player_start"], 2)})
    cp = A["anchor.collision_post"]
    left = np.array([-1.0, 0, 0])   # the player faces -Z, so their left is -X
    d = cp - ps
    check("the collision post is 2 m to the player's left (-X), off the walk to the roost",
          abs(np.dot(d, left) - 2.0) < 0.1 and abs(d[2]) < 0.1 and np.allclose(cp, A["place.collision-post"], atol=1e-6),
          {"anchor.collision_post": r(cp), "place.collision-post": r(A["place.collision-post"])})
    check("anchor.rafi is just to the right of the roost (+X), facing +Z", np.allclose(A["anchor.rafi"][[0, 2]], (2.6, 0.6), atol=0.05) and abs(Y["anchor.rafi"]) < 1,
          {"position": r(A["anchor.rafi"]), "yaw_deg": r(Y["anchor.rafi"], 2)})
    cb = A["place.chalk-board"]
    to_start = math.degrees(math.atan2(ps[0] - cb[0], ps[2] - cb[2]))
    check("place.chalk-board is at about (3.6, 0, 0.2), turned a little toward the start",
          np.allclose(cb[[0, 2]], (3.6, 0.2), atol=0.05) and -30 < Y["place.chalk-board"] < 0 and abs(Y["place.chalk-board"] - to_start) < abs(to_start),
          {"position": r(cb), "yaw_deg": r(Y["place.chalk-board"], 2), "yaw_straight_at_the_start_deg": r(to_start, 2)})
    bk = A["place.bakery"]
    pad_c = np.array([(L.BAKERY_PAD[0] + L.BAKERY_PAD[1]) / 2, 0, (L.BAKERY_PAD[2] + L.BAKERY_PAD[3]) / 2])
    check("the bakery is 20 to 25 m to the left (-X); place.bakery is the middle of its pad's front edge, about 17 m from the roost, its +Z toward the roost",
          abs(np.linalg.norm(bk) - 17) < 0.5 and bk[0] < 0 and 20 <= np.linalg.norm(pad_c) <= 25 and abs(Y["place.bakery"] - 90) < 0.5
          and abs(bk[0] - L.BAKERY_PAD[1]) < 1e-6 and abs(bk[2] - pad_c[2]) < 1e-6,
          {"place.bakery": r(bk), "front_edge_m": r(np.linalg.norm(bk), 2), "pad_middle_m": r(np.linalg.norm(pad_c), 2), "yaw_deg": r(Y["place.bakery"], 2)})
    check("the bakery pad is exactly 14 m along the bakery's X by 16 m along its Z",
          abs((L.BAKERY_PAD[3] - L.BAKERY_PAD[2]) - 14.0) < 1e-9 and abs((L.BAKERY_PAD[1] - L.BAKERY_PAD[0]) - 16.0) < 1e-9,
          {"world_x": [L.BAKERY_PAD[0], L.BAKERY_PAD[1]], "world_z": [L.BAKERY_PAD[2], L.BAKERY_PAD[3]]})
    dk = A["place.dock"]
    check("place.dock is 25 to 30 m to the front right, at its land end, its +Z out over the right-hand edge",
          25 <= np.linalg.norm(dk) <= 30 and dk[0] > 0 and dk[2] > 0 and abs(Y["place.dock"] - 90) < 0.5,
          {"position": r(dk), "distance_m": r(np.linalg.norm(dk), 2), "yaw_deg": r(Y["place.dock"], 2)})
    fx0, fx1, fz0, fz1, _ = L.FIELD
    check("the long grass is about 20 m behind the roost, about 20 m by 15 m",
          abs((fz0 + fz1) / 2 + 20) < 1 and abs((fx1 - fx0) - 20) < 1 and abs((fz1 - fz0) - 15) < 1,
          {"x": [fx0, fx1], "z": [fz0, fz1]})
    gn, gf = A["anchor.grass_near"], A["anchor.grass_far"]
    check("anchor.grass_near and anchor.grass_far are the middles of the field's near and far sides",
          np.allclose(gn[[0, 2]], (0, fz1), atol=1e-6) and np.allclose(gf[[0, 2]], (0, fz0), atol=1e-6),
          {"grass_near": r(gn), "grass_far": r(gf)})
    gl = [f"anchor.gearling.{i:02d}" for i in (7, 8, 9, 10)]
    P = np.array([A[n] for n in gl])
    D = np.linalg.norm(P[:, None, [0, 2]] - P[None, :, [0, 2]], axis=2) + np.eye(4) * 1e9
    nearest = D.min(axis=1)
    inside = [bool(L.sd_field(np.array([p[0]]), np.array([p[2]]))[0] < -1.0) for p in P]
    check("anchor.gearling.07 to .10 are inside the long grass, 2 to 6 m apart",
          all(inside) and D.min() >= 2.0 and nearest.max() <= 6.0,
          {"nearest_m": r(nearest, 2), "closest_pair_m": r(D.min(), 2), "inside_long_grass": inside})

    # --- the surfaces -------------------------------------------------------------------------------------
    Ps, Ts, info_s = g.mesh("haven-ground.surface")
    Pd, Td, _ = g.mesh("haven-ground.deck")
    Pc, Tc, _ = g.mesh("haven-ground.collision")
    Pwc, Twc, _ = g.mesh("wall.collision")
    mat_s = np.concatenate([np.full(i["triangles"], i["material"]) for i in info_s])
    Td_up, _ = up_faces(Pd, Td, 0.9)
    vis = TriLocator(np.vstack([Ps, Pd]), np.vstack([Ts, Td_up + len(Ps)]))
    surf = TriLocator(Ps, Ts, mat_s)
    Tc_up, nc_up = up_faces(Pc, Tc, 0.05)
    col = TriLocator(Pc, Tc_up)
    Twc_up, _ = up_faces(Pwc, Twc, 0.9)
    wall_top = TriLocator(Pwc, Twc_up)

    _, ns = up_faces(Ps, Ts, -2)
    check("haven-ground.surface faces up everywhere", bool((ns[:, 1] > 0).all()), {"lowest_normal_y": r(ns[:, 1].min(), 3)})
    deck_top = Pd[np.unique(Td_up)]
    check("the deck covers x -4 to 4 and z -3 to 3 with its top at y 0",
          np.allclose([deck_top[:, 0].min(), deck_top[:, 0].max(), deck_top[:, 2].min(), deck_top[:, 2].max()], L.DECK, atol=1e-5)
          and np.abs(deck_top[:, 1]).max() < 1e-6, {"top_y_max_abs": float(np.abs(deck_top[:, 1]).max())})

    # anchors on the ground stand on the built ground (the props' own nodes stand on the props: assemble.py checks them)
    table = L.anchor_table()
    on_ground = [n for n in want + PLACES if n in table and table[n]["ground"]]
    errs = {}
    for n in on_ground:
        h = col.height(A[n][0], A[n][2])
        errs[n] = None if h is None else abs(h - A[n][1])
    bad = {k: v for k, v in errs.items() if v is None or v > 0.002}
    check("every ground anchor and placement node stands on haven-ground.collision (within 2 mm)", not bad,
          {"worst_m": r(max(v for v in errs.values() if v is not None), 6), "bad": bad})

    # collisions closed
    ci = closed_info(Pc, Tc)
    check("haven-ground.collision is one closed shell facing outward",
          ci["shells"] == 1 and ci["edges_without_opposite"] == 0 and ci["repeated_directed_edges"] == 0 and ci["volume_m3"] > 0 and ci["degenerate_triangles"] == 0, ci)
    wi = closed_info(Pwc, Twc)
    check("wall.collision is one closed shell facing outward",
          wi["shells"] == 1 and wi["edges_without_opposite"] == 0 and wi["repeated_directed_edges"] == 0 and wi["volume_m3"] > 0, wi)

    # walkable collision within 2 mm of the visible ground
    pts = []
    Tw_, _ = weld(Pc, Tc_up)
    cent = Pc[Tc_up].mean(axis=1)
    pts = np.vstack([Pc[np.unique(Tc_up)], cent])
    diffs, nohit = [], 0
    for x, y, z in pts:
        h = vis.height(x, z, tol=1e-6)
        if h is None:
            nohit += 1
        else:
            diffs.append(abs(h - y))
    diffs = np.array(diffs)
    check("every walkable surface of haven-ground.collision lies within 2 mm of the visible ground (surface or deck)",
          nohit == 0 and diffs.max() <= 0.002,
          {"points": int(len(pts)), "max_m": r(diffs.max(), 6), "points_with_no_visible_ground": nohit})
    # the collision stays under the bakery's yard and the dock's deck
    def area_heights(x0, x1, z0, z1, step=0.25, loc=col):
        out = []
        for x in np.arange(x0 + 1e-3, x1, step):
            for z in np.arange(z0 + 1e-3, z1, step):
                out.append(loc.height(x, z))
        return out
    hb = area_heights(*L.BAKERY_PAD)
    hd = area_heights(L.DOCK_PAD[0], L.DOCK_PAD[1] - 1e-3, L.DOCK_PAD[2], L.DOCK_PAD[3])
    check("haven-ground.collision is under the whole bakery pad (its yard) and the dock's land end, flat at y 0",
          None not in hb and None not in hd and max(abs(h) for h in hb + hd) < 0.001,
          {"bakery_samples": len(hb), "dock_samples": len(hd), "max_abs_y_m": r(max(abs(h) for h in hb + hd if h is not None), 6)})

    # flat ground where props stand
    def flat_box(cx, cz, hx, hz, yaw, step=0.1):
        t = math.radians(yaw)
        out = []
        for a in np.arange(-hx, hx + 1e-9, step):
            for b in np.arange(-hz, hz + 1e-9, step):
                x = cx + a * math.cos(t) + b * math.sin(t)
                z = cz - a * math.sin(t) + b * math.cos(t)
                out.append(col.height(x, z))
        return out
    cx, cz, hx, hz, yaw = L.CHALK_FLAT
    fc = flat_box(cx, cz, hx, hz, yaw)
    fp = [col.height(L.POST[0] + 1.0 * math.cos(a) * s, L.POST[1] + 1.0 * math.sin(a) * s) for a in np.linspace(0, 2 * math.pi, 24) for s in (0.0, 0.5, 1.0)]
    check("flat ground round place.chalk-board (2 m by 1.5 m), at the collision post (1 m round it) and at the dock's land end (4 m by 4 m)",
          None not in fc + fp and np.ptp(fc) < 0.001 and np.ptp(fp) < 0.001 and np.ptp([h for h in hd]) < 0.001,
          {"chalk_board_range_m": r(np.ptp(fc), 6), "post_range_m": r(np.ptp(fp), 6), "dock_range_m": r(np.ptp(hd), 6)})

    # slopes
    sl = slope_deg(nc_up)
    worst = int(np.argmax(sl))
    wc = Pc[Tc_up[worst]].mean(axis=0)
    check("no walkable slope is steeper than 35 degrees", sl.max() <= 35.0, {"steepest_deg": r(sl.max(), 2), "where": r(wc, 2)})
    t, _ = col.find(A["anchor.bank"][0], A["anchor.bank"][2])
    n = np.cross(Pc[Tc_up[t, 1]] - Pc[Tc_up[t, 0]], Pc[Tc_up[t, 2]] - Pc[Tc_up[t, 0]])
    n /= np.linalg.norm(n)
    bank_deg = math.degrees(math.acos(n[1]))
    hz_ = A["anchor.bank"][2]
    top_h, foot_h = col.height(L.BANK_X0 - 0.5, hz_), col.height(L.BANK_X1 + 0.5, hz_)
    mid = (top_h + foot_h) / 2
    falls_x = n[0] > 0
    check("the bank slopes 15 to 20 degrees down toward the edge (+X) beside the long grass; anchor.bank is the middle of its slope",
          15 <= bank_deg <= 20 and falls_x and abs(A["anchor.bank"][1] - mid) < 0.15 and L.BANK_X0 > fx1,
          {"slope_at_anchor_deg": r(bank_deg, 2), "anchor_y": r(A["anchor.bank"][1], 3), "top_y": r(top_h, 3), "foot_y": r(foot_h, 3),
           "falls_toward": "+X" if falls_x else "-X"})

    # the rim and the edge points
    loops = rim_loops(Ps, Ts)
    rim = max(loops, key=lambda lp: abs(poly_area(lp[:, [0, 2]])))
    rim_seg = L.polyline_segments(rim[:, [0, 2]], closed=True)
    es = g.node("haven-ground").get("extras", {}).get("m1_edge_points")
    E = np.array(es, np.float64) if es else np.zeros((0, 3))
    off_rim = L.dist_to_segments(E[:, 0], E[:, 2], rim_seg) if len(E) else np.zeros(0)
    yerr = [abs(col.height(x, z, tol=1e-3) - y) if col.height(x, z, tol=1e-3) is not None else 9 for x, y, z in E]   # the .glb holds 32-bit floats
    # along the rim: every metre, with gaps only at the three stretches layout.py leaves out
    line = L.walkable_rim_polyline()
    S = np.concatenate([[0.0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))])
    planned, s_pts = L.edge_points(with_s=True)
    same = len(planned) == len(E) and np.abs(planned[:, [0, 2]] - E[:, [0, 2]]).max() < 1e-4
    ds = np.diff(s_pts)
    steps = ds[np.abs(ds - L.EDGE_STEP_M) < 1e-6]
    gaps = [[r(s_pts[i], 2), r(s_pts[i + 1], 2)] for i in np.nonzero(np.abs(ds - L.EDGE_STEP_M) > 1e-6)[0]]
    spacing = np.linalg.norm(np.diff(E[:, [0, 2]], axis=0), axis=1)[np.abs(ds - L.EDGE_STEP_M) < 1e-6]
    ss = np.arange(0.005, S[-1], 0.01)
    sx, sz = np.interp(ss, S, line[:, 0]), np.interp(ss, S, line[:, 1])
    skipped = L.edge_skipped(sx, sz)
    near = np.abs(ss[:, None] - s_pts[None, :]).min(axis=1)
    open_rim = (sx >= L.WALL_LEFT_X + L.WALL_THICK / 2) & (sz <= L.WALL_FRONT_Z - L.WALL_THICK / 2)
    covered = ~skipped & (near <= L.EDGE_STEP_M + 0.005)
    check("edge points: every metre along the walkable rim, in the root's extras (m1_edge_points), at the rim's height, missing only where "
          "the harness's straight fall walk would run into a solid (layout.edge_skipped: the wall ends and the dock's land end)",
          len(E) >= 100 and same and np.abs(spacing - 1.0).max() < 0.02 and off_rim.max() < 0.005 and max(yerr) < 0.002
          and bool(covered[~skipped].all()) and len(gaps) == 1,
          {"count": int(len(E)), "spacing_m": [r(spacing.min(), 4), r(spacing.max(), 4)], "gaps_along_the_rim_m": gaps,
           "rim_m": r(S[-1], 2), "open_rim_between_the_walls_m": r(0.01 * open_rim.sum(), 2),
           "open_rim_with_points_m": r(0.01 * (covered & open_rim).sum(), 2), "open_rim_left_out_m": r(0.01 * (skipped & open_rim).sum(), 2),
           "farthest_from_a_point_along_the_rim_m": r(near[~skipped].max(), 3),
           "max_off_rim_m": r(off_rim.max(), 5), "max_height_error_m": r(max(yerr), 6)})
    # the harness's 100 falls (probe.js seqFalls)
    roost = A["anchor.roost"]
    bad = []
    for k in range(100):
        i = min(len(E) - 1, int(math.floor((k + 0.5) * len(E) / 100)))
        e = E[i]
        v = np.array([roost[0] - e[0], roost[2] - e[2]])
        v /= np.linalg.norm(v)
        inland = (e[0] + 3 * v[0], e[2] + 3 * v[1])
        past = (e[0] - 2 * v[0], e[2] - 2 * v[1])
        hi = col.height(*inland)
        hp = col.height(*past)
        blocked = wall_top.height(*inland) is not None or wall_top.height(*past) is not None or path_hits_wall(inland, past, wall_top)
        if hi is None or (hp is not None and e[1] - hp < 3.0) or blocked:
            bad.append({"k": k + 1, "edge": r(e, 2), "inland_ground": hi, "past_ground": hp, "wall": blocked})
    check("the harness's 100 fall tests: 3 m inland is walkable ground, 2 m past the edge has no ground within 3 m below, no wall in the way",
          not bad, {"bad": bad[:5], "bad_count": len(bad)})
    # the walkable ground ends only at the rim and the walls
    check("the visible ground stops at the rim: one outer rim loop, the deck its only hole",
          len(loops) == 2, {"loops": len(loops)})

    # the wall
    seg_pts = [(L.WALL_LEFT_X, z) for z in np.arange(L.OUTLINE_Z0 - 0.9, L.WALL_FRONT_Z + 1e-9, 0.25)]
    seg_pts += [(x, L.WALL_FRONT_Z) for x in np.arange(L.WALL_LEFT_X, L.OUTLINE_X1 + 0.9, 0.25)]
    gaps = [p for p in seg_pts if wall_top.height(*p) is None]
    wall_y = max(Pwc[:, 1])
    ix, iz = L.WALL_LEFT_X + L.WALL_THICK / 2, L.WALL_FRONT_Z - L.WALL_THICK / 2      # the inner faces
    foot = [col.height(x, z) for x in np.arange(ix + 0.05, ix + 3.0, 0.25) for z in np.arange(-39.4, iz, 0.25)]
    foot += [col.height(x, z) for x in np.arange(ix + 0.05, 25.0, 0.25) for z in np.arange(iz - 3.0, iz - 0.05, 0.25)]
    foot = [h for h in foot if h is not None]
    Pwv, Twv, _ = g.mesh("wall")
    Twv_up, _ = up_faces(Pwv, Twv, 0.9)
    wall_vis = TriLocator(Pwv, Twv_up)
    tops = [wall_vis.top(x, z) for x, z in seg_pts]
    coping = min(h for h in tops if h is not None)        # the lowest top along the wall's centre lines: the coping between the piers
    check("the stone wall closes the left (-X) and the front (+Z), joined at the corner, both ends past the rim, with no gap",
          not gaps, {"samples": len(seg_pts), "gaps": [r(p, 2) for p in gaps[:5]]})
    check(f"the wall is too high to jump or mantle over: its coping and wall.collision's top at least {WALL_CLEAR_M} m (mantle 1.3 + jump 1.0 + 0.2) "
          "over the highest walkable ground within 3 m of it",
          wall_y - max(foot) >= WALL_CLEAR_M and coping - max(foot) >= WALL_CLEAR_M and 2.4 <= coping <= 2.9,
          {"collision_top_y": r(wall_y, 3), "coping_top_y": r(coping, 3), "highest_ground_within_3_m_y": r(max(foot), 3),
           "collision_over_it_m": r(wall_y - max(foot), 3), "coping_over_it_m": r(coping - max(foot), 3), "samples": len(foot)})

    # grass
    with_color = []
    for f in (g, isl, far):
        for m in f.js["meshes"]:
            if any("COLOR_0" in p["attributes"] for p in m["primitives"]):
                with_color.append(m["name"])
    check("COLOR_0 (the grass amounts) is on haven-ground.surface and islet.top only", sorted(with_color) == ["haven-ground.surface", "islet.top"], sorted(with_color))
    cols0 = g.attribute("haven-ground.surface", "COLOR_0")
    C = np.vstack(cols0)
    gr = C[:, 0]
    x, z = Ps[:, 0], Ps[:, 2]
    check("the grass amount is the red channel, greyscale, alpha 1, values 0 to 1",
          np.allclose(C[:, 0], C[:, 1], atol=1e-4) and np.allclose(C[:, 0], C[:, 2], atol=1e-4) and np.allclose(C[:, 3], 1, atol=1e-4) and gr.min() >= 0 and gr.max() <= 1,
          {"min": r(gr.min(), 5), "max": r(gr.max(), 5)})
    zones = {
        "paths": L.sd_paths(x, z) <= 0.0,
        "plaza": L.sd_plaza(x, z) <= 0.0,
        "pads": L.sd_pads(x, z) <= 0.0,
        "within 3 m of the roost's footprint": L.sd_roost_clear(x, z) <= 0.0,
        "the collision post": L.sd_post(x, z) <= 0.3,
        "the wall's foot": L.sd_wall_foot(x, z) <= 0.3,
    }
    zres = {k: {"vertices": int(m.sum()), "max_amount": r(gr[m].max() if m.any() else 0.0, 5)} for k, m in zones.items()}
    check("no grass on the paths, the plaza, the pads, the post's foot, the wall's foot or within 3 m of the roost's footprint (and the deck has no COLOR_0)",
          all(v["max_amount"] == 0 for v in zres.values()), zres)
    sdf = L.sd_field(x, z)
    deep = sdf < -L.FIELD_RAMP_M
    lawn = (sdf > L.FIELD_RAMP_M) & (L.sd_paved(x, z) > 1.0) & (L.sd_roost_clear(x, z) > 0.6) & (L.sd_post(x, z) > 1.0) & (L.sd_wall_foot(x, z) > 1.1)
    check("long grass (1.0) fills the field and full lawn (0.5) the rest of the ground",
          np.allclose(gr[deep], 1.0, atol=1e-4) and np.allclose(gr[lawn], 0.5, atol=1e-4),
          {"field_vertices": int(deep.sum()), "field_min": r(gr[deep].min(), 5), "lawn_vertices": int(lawn.sum()),
           "lawn_range": [r(gr[lawn].min(), 5), r(gr[lawn].max(), 5)]})
    gpos = [float(L.grass(np.array([A[n][0]]), np.array([A[n][2]]))[0]) for n in gl]
    check("the four long-grass Gearlings stand in long grass (1.0)", all(abs(v - 1) < 1e-6 for v in gpos), r(gpos, 4))
    # paths: about 2 m wide, and they reach what they join
    widths = {}
    for name, line in L.path_lines().items():
        mpt = line[len(line) // 2]
        tng = line[len(line) // 2 + 1] - line[len(line) // 2 - 1]
        tng /= np.linalg.norm(tng)
        nrm = np.array([-tng[1], tng[0]])
        ss = np.arange(-2.0, 2.0001, 0.01)
        onp = []
        for s in ss:
            f_ = surf.find(mpt[0] + nrm[0] * s, mpt[1] + nrm[1] * s, 1e-6)
            onp.append(f_ is not None and surf.mat[f_[0]] == mat_index(g, "m1-path"))
        widths[name] = r(np.sum(onp) * 0.01, 2)
    ends = {
        "start-roost": (horiz(A["anchor.player_start"], (L.PATHS["start-roost"][0][0], 0, L.PATHS["start-roost"][0][1])) < 1.5, L.sd_plaza(np.array([L.PATHS["start-roost"][-1][0]]), np.array([L.PATHS["start-roost"][-1][1]]))[0] < 0),
        "roost-bakery": (L.sd_plaza(np.array([-4.6]), np.array([0.9]))[0] < 0, L.sd_paths(np.array([bk[0] - 0.3]), np.array([bk[2]]))[0] < -0.5),
        "roost-dock": (True, L.sd_rect(np.array([21.8]), np.array([13.0]), *L.DOCK_PAD)[0] < 0),
        "roost-grass": (True, abs(float(L.sd_field(np.array([L.PATHS["roost-grass"][-1][0]]), np.array([L.PATHS["roost-grass"][-1][1] - L.PATH_HALF_WIDTH]))[0])) < 1.0),
    }
    check("paths about 2 m wide from the start to the roost, and from the roost to the bakery's gate, the dock and the long grass",
          all(1.9 <= w <= 2.1 for w in widths.values()) and all(a and b for a, b in ends.values()),
          {"widths_m": widths, "joined": {k: bool(a and b) for k, (a, b) in ends.items()}})

    # the roost frame's real footprint, if the props job has made it
    if os.path.exists(ROOST_FRAME_GLB):
        rf = Glb(os.path.relpath(ROOST_FRAME_GLB, OUT))
        pts_rf = []
        for nme, i in rf.names.items():
            if "mesh" in rf.js["nodes"][i]:
                Pr, _, _ = rf.mesh(nme)
                pts_rf.append(Pr)
        Pr = np.vstack(pts_rf)
        fp = (Pr[:, 0].min(), Pr[:, 0].max(), Pr[:, 2].min(), Pr[:, 2].max())
        inside_fp = fp[0] >= L.ROOST_FOOTPRINT[0] and fp[1] <= L.ROOST_FOOTPRINT[1] and fp[2] >= L.ROOST_FOOTPRINT[2] and fp[3] <= L.ROOST_FOOTPRINT[3]
        check("the props job's roost-frame.glb (as it is now) fits inside the footprint the no-grass zone is drawn round",
              inside_fp, {"roost_frame_xz": r(fp, 3), "footprint_used": list(L.ROOST_FOOTPRINT)})

    # edge walk and islet
    ews, ewe = A["anchor.edge_walk_start"], A["anchor.edge_walk_end"]
    d_s = L.dist_to_segments([ews[0]], [ews[2]], rim_seg)[0]
    d_e = L.dist_to_segments([ewe[0]], [ewe[2]], rim_seg)[0]
    check("anchor.edge_walk_start and _end run along the edge (within 3 m of the rim), the end at the foot of the bank",
          d_s <= 3 and d_e <= 3 and ewe[0] >= L.BANK_X1 and abs(ewe[1] + L.BANK_DROP) < 0.2 and abs(Y["anchor.edge_walk_start"] - (Y["anchor.edge_walk_end"])) < 1e-3,
          {"start": r(ews), "end": r(ewe), "start_to_rim_m": r(d_s, 2), "end_to_rim_m": r(d_e, 2)})
    Pt, Tt, _ = isl.mesh("islet.top")
    ist = TriLocator(Pt, Tt)
    il = A["place.islet"]
    m_isl = g.matrix("place.islet")
    out_xz = np.array([(m_isl @ np.array([p[0], p[1], p[2], 1.0]))[[0, 2]] for p in Pt])
    rim_d = L.dist_to_segments(out_xz[:, 0], out_xz[:, 1], rim_seg)
    c_d = L.dist_to_segments([il[0]], [il[2]], rim_seg)[0]
    near_rim = rim[np.argmin(np.hypot(rim[:, 0] - il[0], rim[:, 2] - il[2]))]
    irim = max(rim_loops(Pt, Tt), key=len)
    across = 2 * float(np.mean(np.hypot(irim[:, 0], irim[:, 2])))
    check("the islet: about 8 m across, its top's middle at its origin, 10 to 15 m out from the edge, 6 to 12 m lower, beside the bank's foot",
          7 <= across <= 9 and abs(ist.height(0.0, 0.0)) < 0.001 and 10 <= rim_d.min() <= 15 and 6 <= near_rim[1] - il[1] <= 12
          and np.allclose(il, A["anchor.islet"], atol=1e-6) and abs(Y["place.islet"] - Y["anchor.islet"]) < 1e-3 and il[2] < L.BANK_Z_FULL,
          {"across_m": r(across, 2), "gap_to_rim_m": r(rim_d.min(), 2), "middle_to_rim_m": r(c_d, 2), "lower_than_the_nearest_rim_m": r(near_rim[1] - il[1], 2),
           "lower_than_the_deck_m": r(-il[1], 2)})
    icol = [n for n in isl.names if n.endswith(".collision")]
    check("the islet is out of reach: no collision, and the gap is wider than any jump", not icol and rim_d.min() > 5, {"collision_nodes": icol})
    ig = np.vstack(isl.attribute("islet.top", "COLOR_0"))[:, 0]
    check("the islet carries its own grass: lawn at its edge, long grass in its middle",
          abs(ig.min() - 0.5) < 1e-3 and abs(ig.max() - 1.0) < 1e-3, {"range": [r(ig.min(), 4), r(ig.max(), 4)]})

    # the rocky undersides: no holes (their only open edge is the rim they hang from) and no rock out past the rim
    for gf, under, top in ((g, "haven-ground.underside", "haven-ground.surface"), (isl, "islet.underside", "islet.top")):
        Pu, Tu, _ = gf.mesh(under)
        Pq, Tq, _ = gf.mesh(top)
        trim = max(rim_loops(Pq, Tq), key=lambda lp: abs(poly_area(lp[:, [0, 2]])))
        tseg = L.polyline_segments(trim[:, [0, 2]], closed=True)
        ul = rim_loops(Pu, Tu)
        on_rim = max(float(L.dist_to_segments(lp[:, 0], lp[:, 2], tseg).max()) for lp in ul) if ul else 0.0
        inside = L.point_in_polygon(Pu[:, 0], Pu[:, 2], trim[:, [0, 2]]) | (L.dist_to_segments(Pu[:, 0], Pu[:, 2], tseg) < 1e-3)
        check(f"{under}: no holes (its one open edge is the rim it hangs from), and no rock out past the rim seen from above",
              len(ul) == 1 and on_rim < 1e-3 and bool(inside.all()),
              {"open_loops": len(ul), "open_edge_off_the_rim_m": r(on_rim, 5), "points_past_the_rim": int((~inside).sum()),
               "depth_m": r(-(Pu[:, 1].min() - trim[:, 1].max()), 2), "triangles": int(len(Tu))})

    # far islands
    fres, fok = {}, True
    for nme in ("far.1", "far.2", "far.3", "far.4"):
        a = "anchor." + nme
        m_far, m_anchor = far.matrix(nme), g.matrix(a)
        Pf, Tf, _ = far.mesh(nme)
        dist = float(np.linalg.norm(m_anchor[:3, 3]))
        same = np.allclose(m_far, m_anchor, atol=1e-4)
        fres[nme] = {"distance_m": r(dist, 1), "y": r(m_anchor[1, 3], 1), "triangles": int(len(Tf)), "at_its_anchor": bool(same),
                     "lowest_y": r(Pf[:, 1].min(), 1), "highest_y": r(Pf[:, 1].max(), 1)}
        fok &= same and 400 <= dist <= 3000 and 2000 <= len(Tf) <= 4000
    ys = [v["y"] for v in fres.values()]
    check("3 to 5 far islands, each its own node at its anchor.far.N, 400 m to 3 km away, some higher and some lower, a few thousand triangles each",
          fok and min(ys) < 0 < max(ys), fres)

    # sun and wind
    zs = Z["anchor.sun"]
    elev = math.degrees(math.asin(zs[1]))
    az = math.degrees(math.atan2(zs[0], zs[2]))
    check("anchor.sun: its -Z along the sunlight, about 50 degrees up, lighting the roost's front from the front left (toward +Z and -X, azimuth -45; ruling M15)",
          40 <= elev <= 55 and zs[2] > 0 and zs[0] < 0 and abs(az - L.SUN_AZIMUTH_DEG) < 0.01 and abs(L.SUN_AZIMUTH_DEG + 45.0) < 1e-9,
          {"to_the_sun": r(zs, 6), "light_travels": r(-zs, 6), "elevation_deg": r(elev, 2), "azimuth_deg_from_+Z_toward_+X": r(az, 2)})
    zw = Z["anchor.wind"]
    travel = -zw
    starts = [A[n] for n in gl + ["anchor.grass_near", "anchor.grass_far"]] + [A["anchor.wind"]]
    ups = [exit_of(p, -travel) for p in starts]
    downs = [exit_of(p, travel) for p in starts]
    check("anchor.wind: its -Z level, blowing in from the cloud sea's side (an open edge upwind), across the long grass and on toward an open edge",
          abs(zw[1]) < 1e-6 and all(u == "rim" for u in ups) and all(d == "rim" for d in downs),
          {"travels": r(travel, 4), "upwind_exits": ups, "downwind_exits": downs})

    # triangle counts, materials, validator
    tri = {}
    for f in (g, isl, far):
        for m in f.js["meshes"]:
            tri[m["name"]] = int(sum(f.js["accessors"][p["indices"]]["count"] // 3 for p in m["primitives"]))
    check("triangle counts", True, tri)
    orm = []
    for f in (g, isl):
        for m in f.js["materials"]:
            mr = m.get("pbrMetallicRoughness", {}).get("metallicRoughnessTexture", {}).get("index")
            oc = m.get("occlusionTexture", {}).get("index")
            orm.append(mr is not None and mr == oc and "normalTexture" in m and "baseColorTexture" in m["pbrMetallicRoughness"] and not m.get("doubleSided", False))
    check("ground materials: base colour, normal and one ORM map (occlusion, roughness, metal) each, single-sided", all(orm), {"materials": len(orm)})
    val = validate()
    check("Khronos glTF validator: no errors", val is not None and all(v["errors"] == 0 for v in val.values()),
          None if val is None else {os.path.basename(k): {"errors": v["errors"], "warnings": v["warnings"], "messages": v["messages"][:3]} for k, v in val.items()})

    # write
    wpath = os.path.join(OUT, "world.json")
    with open(wpath) as fh:
        w = json.load(fh)
    w["checks"] = {"made_by": "tools/art/m1/world/check_world.py", "passed": sum(c["ok"] for c in RESULTS), "failed": sum(not c["ok"] for c in RESULTS),
                   "results": RESULTS}
    with open(wpath, "w") as fh:
        json.dump(w, fh, indent=1, default=float)
    print(f"{sum(c['ok'] for c in RESULTS)} passed, {sum(not c['ok'] for c in RESULTS)} failed")
    return 0 if all(c["ok"] for c in RESULTS) else 1


def mat_index(f, name):
    for i, m in enumerate(f.js["materials"]):
        if m.get("name") == name:
            return i
    return -1


def boundary_edges(T):
    e = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    s = set(map(tuple, e.tolist()))
    return np.array([a for a, b in e.tolist() if (b, a) not in s])


def rim_loops(P, T):
    Pw, Tw = weld(P, T)
    e = np.concatenate([Tw[:, [0, 1]], Tw[:, [1, 2]], Tw[:, [2, 0]]])
    s = set(map(tuple, e.tolist()))
    nxt = {a: b for a, b in e.tolist() if (b, a) not in s}
    loops, seen = [], set()
    for a in nxt:
        if a in seen:
            continue
        lp, c = [a], nxt[a]
        seen.add(a)
        while c != a:
            lp.append(c)
            seen.add(c)
            c = nxt[c]
        loops.append(Pw[lp])
    return loops


def poly_area(p):
    x, z = p[:, 0], p[:, 1]
    return 0.5 * float(np.sum(x * np.roll(z, -1) - np.roll(x, -1) * z))


def path_hits_wall(a, b, wall_top, step=0.1):
    n = int(math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for i in range(n + 1):
        t = i / n
        if wall_top.height(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) is not None:
            return True
    return False


def exit_of(p, d, step=0.25):
    """Where a ray along the ground from p in direction d leaves the walkable area: 'rim' or 'wall'."""
    x, z = float(p[0]), float(p[2])
    dx, dz = d[0] / math.hypot(d[0], d[2]), d[2] / math.hypot(d[0], d[2])
    for _ in range(4000):
        nx, nz = x + dx * step, z + dz * step
        if not L.walkable_xz(np.array([nx]), np.array([nz]))[0]:
            # still on the island's top but past the walls' line: it crossed a wall; off the top: the open rim
            return "wall" if L.inside_outline(np.array([nx]), np.array([nz]))[0] else "rim"
        x, z = nx, nz
    return "none"


def validate():
    files = [os.path.join(OUT, f) for f in ("haven-ground.glb", "islet.glb", "far-islands.glb")]
    node = os.path.join(NODE_BIN, "node")
    if not os.path.exists(node):
        return None
    try:
        res = subprocess.run([node, os.path.join(HERE, "validate.mjs")] + files, cwd=REPO, capture_output=True, text=True, timeout=300,
                             env={**os.environ, "PATH": NODE_BIN + ":" + os.environ.get("PATH", "")})
        return json.loads(res.stdout)
    except Exception as e:  # noqa: BLE001
        print("validator did not run:", e)
        return None


if __name__ == "__main__":
    sys.exit(main())
