"""Checks on the exported M1 props, read from the .glb files as an engine sees them (glTF axes, metres, +Y up).

  /Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13 -I tools/art/m1/props/checks.py [prop ...]

Prints one line per check and writes art/3d/m1/props/checks.json (each result with its numbers). Exit code 1 if
any check fails. Plain Python 3 + numpy (Blender's bundled Python has both); it changes no file but checks.json.

How the walkable check measures "within 2 mm of the visible surface": a grid of vertical lines over the
collision node's upward faces; at each, the collision's top and the highest visible point from 1 cm above it
down (so a visible thing standing there is met at its own foot); points where another collision node stands
on the surface (a wall on the yard, the counter on the floor) are left out, since nobody stands there.
"""
import glob
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import glbcheck as G  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
OUT = os.path.join(REPO, "art", "3d", "m1", "props")
GEARLINGS = os.path.join(REPO, "art", "3d", "gearlings")
TEST_TRELLIS = os.path.join(REPO, "art", "anim", "climb", "r8c", "skywright-test-trellis.glb")   # round 8b's, byte for byte
TRELLIS_SPEC = os.path.join(REPO, "tools", "anim", "specs", "trellis.json")   # the motion proof's spec, byte for byte
SP = json.load(open(TRELLIS_SPEC))
ROOF_Z = SP["rungs"] * SP["spacing"]
RESULTS = []
TOL = 0.002            # the kit's 2 mm


def check(prop, what, ok, detail):
    RESULTS.append({"prop": prop, "what": what, "ok": bool(ok), "detail": detail})
    print(("PASS " if ok else "FAIL ") + f"[{prop}] {what}: {detail}")


def r(v, n=4):
    return np.round(np.asarray(v, dtype=float), n).tolist()


# ------------------------------------------------------------------ reading a file

class Glb:
    def __init__(self, path):
        self.path = path
        self.js, self.bn = G.load(path)
        self.W = G.world_nodes(self.js)
        self.meshes = {}
        for name, (i, M) in self.W.items():
            n = self.js["nodes"][i]
            if "mesh" in n:
                self.meshes[name] = G.mesh_tris(self.js, self.bn, n["mesh"], M)

    def node(self, name):
        return self.js["nodes"][self.W[name][0]]

    def pos(self, name):
        return self.W[name][1][:3, 3].copy()

    def rot(self, name):
        return self.W[name][1][:3, :3].copy()

    def cols(self):
        return {k: v for k, v in self.meshes.items() if k.endswith(".collision")}

    def vis(self):
        return {k: v for k, v in self.meshes.items() if not k.endswith(".collision")}

    def vis_all(self):
        return join(list(self.vis().values()))


def join(parts):
    P, T, base = [], [], 0
    for p, t in parts:
        P.append(p)
        T.append(t + base)
        base += len(p)
    return np.concatenate(P), np.concatenate(T)


def prop_glb(prop):
    return os.path.join(OUT, prop, prop + ".glb")


# ------------------------------------------------------------------ geometry

def ray_down(P, T, xz, y0, below=None):
    """For a vertical line at each (x, z) (N x 2): the highest point of the mesh at or below y0 (a number or one per
    point), or nan. below: also leave out points more than this far under y0."""
    xz = np.asarray(xz, dtype=float).reshape(-1, 2)
    y0 = np.broadcast_to(np.asarray(y0, dtype=float), (len(xz),))
    A, B, C = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    lo = np.minimum(np.minimum(A[:, 1], B[:, 1]), C[:, 1])
    hi = np.maximum(np.maximum(A[:, 1], B[:, 1]), C[:, 1])
    keep = lo <= y0.max() + 1e-9
    if below is not None:
        keep &= hi >= (y0 - below).min() - 1e-9
    for k in (0, 2):
        j = 0 if k == 0 else 1
        keep &= np.maximum(np.maximum(A[:, k], B[:, k]), C[:, k]) >= xz[:, j].min() - 1e-9
        keep &= np.minimum(np.minimum(A[:, k], B[:, k]), C[:, k]) <= xz[:, j].max() + 1e-9
    A, B, C = A[keep], B[keep], C[keep]
    out = np.full(len(xz), np.nan)
    if not len(A):
        return out
    v0x, v0z, v1x, v1z = B[:, 0] - A[:, 0], B[:, 2] - A[:, 2], C[:, 0] - A[:, 0], C[:, 2] - A[:, 2]
    den = v0x * v1z - v1x * v0z
    ok = np.abs(den) > 1e-14
    A, B, C, v0x, v0z, v1x, v1z, den = (a[ok] for a in (A, B, C, v0x, v0z, v1x, v1z, den))
    step = max(1, int(3e6 // max(len(A), 1)))
    for s in range(0, len(xz), step):
        px = xz[s:s + step, 0][:, None] - A[:, 0]
        pz = xz[s:s + step, 1][:, None] - A[:, 2]
        b1 = (px * v1z - v1x * pz) / den
        b2 = (v0x * pz - px * v0z) / den
        b0 = 1 - b1 - b2
        e = -1e-9
        y = b0 * A[:, 1] + b1 * B[:, 1] + b2 * C[:, 1]
        top = y0[s:s + step, None]
        good = (b0 >= e) & (b1 >= e) & (b2 >= e) & (y <= top + 1e-9)
        if below is not None:
            good &= y >= top - below - 1e-9
        y = np.where(good, y, -np.inf)
        m = y.max(1)
        out[s:s + step] = np.where(np.isfinite(m), m, np.nan)
    return out


def span(P, T, xz):
    """(lowest, highest) point of the mesh on a vertical line at each (x, z); nan where it has none."""
    hi = ray_down(P, T, xz, 1e9)
    lo = -ray_down(P * np.array([1.0, -1.0, 1.0]), T, xz, 1e9)
    return lo, hi


def shells(P, T, tol=1e-6):
    """The connected pieces of a mesh, each as (P, T)."""
    key = np.round(P / tol).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True)
    inv = inv.ravel()
    t = inv[T]
    par = np.arange(inv.max() + 1)

    def find(a):
        while par[a] != a:
            par[a] = par[par[a]]
            a = par[a]
        return a
    for a, b, c in t:
        for x in (b, c):
            ra, rx = find(a), find(x)
            if ra != rx:
                par[rx] = ra
    roots = np.array([find(a) for a in t[:, 0]])
    out = []
    for rt in np.unique(roots):
        tt = T[roots == rt]
        used = np.unique(tt)
        remap = -np.ones(len(P), dtype=np.int64)
        remap[used] = np.arange(len(used))
        out.append((P[used], remap[tt]))
    return out


def planes(P, T):
    """Face planes (unit normals, offsets), leaving out sliver triangles (under 0.1 mm^2: hull builders leave a few,
    and their normals are noise)."""
    A, B, C = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    n = np.cross(B - A, C - A)
    ln = np.linalg.norm(n, axis=1)
    ok = ln > 2e-7
    n = n[ok] / ln[ok, None]
    return n, np.einsum("ij,ij->i", n, A[ok])


def is_convex(P, T, tol=5e-4):
    """Convex to within tol (0.5 mm: a hull's near-flat faces come out split into triangles a fraction of a mm off
    one plane)."""
    n, d = planes(P, T)
    return bool(((P @ n.T) - d[None, :] <= tol).all())


def convex_pieces(P, T):
    """A collision node as convex pieces: itself when convex, else its shells (each must be convex)."""
    if is_convex(P, T):
        return [(P, T)]
    out = []
    for p, t in shells(P, T):
        assert is_convex(p, t), "a shell that is not convex"
        out.append((p, t))
    return out


def depth_inside(Q, piece):
    """How deep each point lies inside a convex piece (positive inside, the distance to its nearest face plane)."""
    n, d = planes(*piece)
    return (d[None, :] - Q @ n.T).min(1)


def deepest(Q, pieces):
    """Over every piece: the largest depth of any point, and that piece's index."""
    best, which = -np.inf, None
    for i, pc in enumerate(pieces):
        dd = depth_inside(Q, pc).max()
        if dd > best:
            best, which = dd, i
    return best, which


def up_faces(P, T, min_ny=0.7):
    A, B, C = P[T[:, 0]], P[T[:, 1]], P[T[:, 2]]
    n = np.cross(B - A, C - A)
    ln = np.linalg.norm(n, axis=1)
    ln[ln == 0] = 1
    return T[(n[:, 1] / ln) > min_ny]


def grid_over(P, T, max_pts=8000, inset=0.0):
    x0, x1 = P[:, 0].min() + inset, P[:, 0].max() - inset
    z0, z1 = P[:, 2].min() + inset, P[:, 2].max() - inset
    area = max((x1 - x0) * (z1 - z0), 1e-6)
    step = max(0.005, math.sqrt(area / max_pts))
    xs = np.arange(x0 + step / 2, x1, step)
    zs = np.arange(z0 + step / 2, z1, step)
    X, Z = np.meshgrid(xs, zs)
    return np.stack([X.ravel(), Z.ravel()], 1), step


def walkable(prop, g, node, label=None, others_block=True, extra_vis=None, where=None):
    """The walkable check for one collision node (see the module's header). where: a function of the (x, z) points
    that keeps only the part a player or a Gearling stands on."""
    P, T = g.meshes[node]
    Tu = up_faces(P, T)
    pts, step = grid_over(P[np.unique(Tu)], Tu)
    yc = ray_down(P, Tu, pts, 1e9)
    keep = ~np.isnan(yc)
    if where is not None:
        keep &= where(pts)
    pts, yc = pts[keep], yc[keep]
    n_all = len(pts)
    blocked = np.zeros(len(pts), dtype=bool)
    if others_block:
        for nm, (Q, U) in g.cols().items():
            if nm == node:
                continue
            lo, hi = span(Q, U, pts)
            blocked |= (~np.isnan(hi)) & (hi > yc + 0.005) & (lo < yc + 0.3)
    pts, yc = pts[~blocked], yc[~blocked]
    Pv, Tv = g.vis_all() if extra_vis is None else join(list(g.vis().values()) + extra_vis)
    yv = ray_down(Pv, Tv, pts, yc + 0.01, below=0.3)
    none = np.isnan(yv)
    dev = yc - yv
    ok_pts = (~none) & (np.abs(dev) <= TOL)
    worst = int(np.nanargmax(np.abs(dev))) if (~none).any() else None
    detail = {"grid_step_m": round(step, 4), "points": n_all, "left_out_under_other_solids": int(blocked.sum()),
              "measured": int(len(pts)), "within_2mm": int(ok_pts.sum()),
              "no_visible_surface_within_0.3m": int(none.sum()),
              "largest_gap_mm": round(float(np.nanmax(np.abs(dev))) * 1000, 2) if worst is not None else None,
              "largest_gap_at_xz": r(pts[worst]) if worst is not None else None,
              "collision_top_there_m": round(float(yc[worst]), 4) if worst is not None else None}
    bad = np.where(~ok_pts)[0]
    if len(bad):
        detail["outside_2mm_at_xz_sample"] = [r(pts[i], 3) + [round(float(dev[i]) * 1000, 1) if not none[i] else None]
                                              for i in bad[:12]]
    check(prop, f"walkable {label or node}: collision top within 2 mm of the visible surface", len(bad) == 0, detail)
    return detail


def common(prop, needed_markers=(), floor_exempt=False, floor_allow=None):
    """The checks every prop gets. floor_exempt: the prop does not stand on its pivot's floor (the perch hangs under its
    standing surface, the dock's piers hang over the island's edge); floor_allow: {node: depth} footings meant to sink
    into the ground."""
    path = prop_glb(prop)
    s = G.summary(path)
    g = Glb(path)
    cols = s["collision"]
    check(prop, "has collision nodes, each named *.collision", len(cols) > 0, sorted(cols))
    for n, c in cols.items():
        check(prop, f"{n} is closed", c["closed"],
              {k: c[k] for k in ("triangles", "shells", "volume_m3", "edges_without_opposite", "edges_used_twice_same_way")})
    convex = {n: is_convex(*g.meshes[n]) for n in cols}
    check(prop, "collision nodes that are one convex piece", True,
          {"convex": sum(convex.values()), "not_convex": sorted(n for n, v in convex.items() if not v)})
    root = s["root_nodes"]
    check(prop, "one root node named after the prop, at the origin with no turn", root == [prop] and
          np.allclose(g.W[prop][1], np.eye(4)), root)
    for m in needed_markers:
        ok = m in s["markers"] and "mesh" not in g.node(m)
        check(prop, f"marker {m} (an empty node)", ok, s["markers"].get(m, {}).get("position"))
    ext = s["extensions_used"]
    check(prop, "plain glTF 2.0 binary (no mesh or texture compression)", g.js["asset"]["version"] == "2.0" and not any(
        k in e.lower() for e in ext for k in ("draco", "meshopt", "basisu", "ktx", "quantiz", "webp")), {"extensions": ext})
    check(prop, "textures are PNG or JPEG", all(t["mime"] in ("image/png", "image/jpeg") for t in s["textures"]),
          [(t["name"], t["mime"], t["size_px"]) for t in s["textures"]])
    mats = g.js.get("materials", [])
    # a material without a base colour texture must be a deliberate plain colour (small metal, glass, glow or soot
    # parts) or take its colours from the mesh's vertex colours: never a plain white by mistake
    vc = set()
    for n in g.js["nodes"]:
        if "mesh" in n:
            for p in g.js["meshes"][n["mesh"]]["primitives"]:
                if "COLOR_0" in p["attributes"] and "material" in p:
                    vc.add(p["material"])
    plain, bad = {}, []
    for i, m in enumerate(mats):
        pb = m.get("pbrMetallicRoughness")
        if pb is None:
            bad.append(m.get("name"))
        elif "baseColorTexture" not in pb:
            f = pb.get("baseColorFactor", [1, 1, 1, 1])
            plain[m.get("name")] = "vertex colours" if i in vc else r(f, 3)
            if i not in vc and min(f[:3]) > 0.98:
                bad.append(m.get("name"))
    check(prop, "PBR materials (metallic-roughness; those without a base colour texture are a plain colour or vertex colours)",
          not bad, {"materials": len(mats), "textured": len(mats) - len(plain), "untextured": plain, "wrong": bad})
    if not floor_exempt:
        allow = floor_allow or {}
        low = {n: round(float(P[:, 1].min()), 4) for n, (P, T) in g.vis().items() if P[:, 1].min() < -0.001}
        wrong = {n: y for n, y in low.items() if n not in allow or y < -allow[n] - 0.001}
        check(prop, "stands on y = 0 (nothing more than 1 mm below its floor%s)" % (
            ", but for " + ", ".join(f"{n} ({1000 * d:.0f} mm footing)" for n, d in allow.items()) if allow else ""),
            not wrong, {"lowest_visible_y_m": s["bbox_min"][1], "below_the_floor": low})
    return s, g


def gearling(name):
    """A Gearling file's visible vertices, standing at its origin (glTF axes)."""
    g = Glb(os.path.join(GEARLINGS, name + ".glb"))
    P, _ = g.vis_all()
    return P


def yaw(deg):
    a = math.radians(deg)
    return np.array([[math.cos(a), 0, math.sin(a)], [0, 1, 0], [-math.sin(a), 0, math.cos(a)]])


# ------------------------------------------------------------------ the props

def check_roost_frame():
    prop = "roost-frame"
    spots = [f"perch-spot.{k:02d}" for k in range(1, 11)]
    s, g = common(prop, ["roost-frame"] + spots)
    cols, rows = [-1.28, -0.64, 0.0, 0.64, 1.28], [1.2, 0.4]
    zs = {round(float(g.pos(n)[2]), 5) for n in spots}
    worst = 0.0
    for k, n in enumerate(spots):
        p = g.pos(n)
        worst = max(worst, abs(p[0] - cols[k % 5]), abs(p[1] - rows[k // 5]))
    check(prop, "perch spots in fill order (top row left to right from the front, then the bottom row), at the "
          "layout's columns and rows, one depth, no turn", worst < 1e-4 and len(zs) == 1 and
          all(np.allclose(g.rot(n), np.eye(3)) for n in spots),
          {"largest_error_m": round(worst, 6), "spot_z_m": sorted(zs)})
    P, T = join(list(g.cols().values()))
    xz = np.array([[g.pos(n)[0], g.pos(n)[2]] for n in spots])
    top = ray_down(P, T, xz, np.array([g.pos(n)[1] for n in spots]) - 0.001)
    err = [round(float(g.pos(n)[1] - 0.06 - t), 4) for n, t in zip(spots, top)]
    check(prop, "each perch spot is 0.06 m (the perch's depth) over the collision's beam top, so the perch rests "
          "on its beam", all(abs(e) <= 0.001 for e in err), {"spot_height_minus_0.06_minus_beam_top_m": err})
    Pv, _ = g.vis_all()
    check(prop, "the whole frame lies behind its pivot (anchor.roost is its front)", Pv[:, 2].max() <= 0.001,
          {"frontmost_z_m": round(float(Pv[:, 2].max()), 4)})
    posts = [g.meshes[f"roost-frame.post.{sd}.collision"][0] for sd in "LR" if f"roost-frame.post.{sd}.collision" in g.meshes]
    px = np.concatenate(posts)[:, 0]
    width = float(px.max() - px.min())
    check(prop, "about 3.4 m wide: the posts' outer faces (their collision boxes)", len(posts) == 2 and 3.2 <= width <= 3.6,
          {"across_posts_m": round(width, 3), "posts_x_m": r([px.min(), px.max()], 3),
           "overall_x_m_with_footings_and_lantern": r([s["bbox_min"][0], s["bbox_max"][0]], 3)})


def check_perch():
    prop = "perch"
    s, g = common(prop, ["perch"], floor_exempt=True)
    Pv, _ = g.vis_all()
    check(prop, "hangs 0.06 m below its pivot (the pivot is on its standing surface, so it rests on the frame's beams)",
          abs(Pv[:, 1].min() + 0.06) < 1e-4, {"lowest_y_m": round(float(Pv[:, 1].min()), 5)})
    top = Pv[Pv[:, 1] >= -0.0031]
    size = [float(top[:, 0].max() - top[:, 0].min()), float(top[:, 2].max() - top[:, 2].min())]
    centre = [float(top[:, 0].max() + top[:, 0].min()) / 2, float(top[:, 2].max() + top[:, 2].min()) / 2]
    check(prop, "standing surface 0.44 m x 0.44 m at y = 0, its middle on the pivot",
          abs(size[0] - 0.44) < 1e-4 and abs(size[1] - 0.44) < 1e-4 and max(map(abs, centre)) < 1e-4 and
          abs(Pv[:, 1].max()) < 1e-6, {"size_m": r(size, 5), "middle_m": r(centre, 5), "top_y_m": float(Pv[:, 1].max())})
    walkable(prop, g, "perch.collision", "standing surface (perch.collision)")
    names = {t["name"].split("_")[0] for t in s["textures"]}
    check(prop, "dressed in tex.brass and tex.wood", {"tex.brass", "tex.wood"} <= names, sorted(names))


def check_chalk_board():
    prop = "chalk-board"
    s, g = common(prop, ["chalk-board", "tally-area", "number-area", "spot.chalk_board"])
    wf = s["root_extras"]["writing_face"]
    plane_z = float(wf["plane"].split("=")[1].split("m")[0])
    for n in ("tally-area", "number-area", "spot.chalk_board"):
        ex = s["markers"][n]["extras"]
        p = g.pos(n)
        w, h = ex.get("width_m"), ex.get("height_m")
        inside = (w is not None and p[0] - w / 2 >= wf["x_m"][0] - 1e-4 and p[0] + w / 2 <= wf["x_m"][1] + 1e-4 and
                  p[1] - h / 2 >= wf["y_m"][0] - 1e-4 and p[1] + h / 2 <= wf["y_m"][1] + 1e-4)
        check(prop, f"{n}: an empty on the writing face, facing out (+Z), its rectangle (width_m, height_m) inside "
              "the face", inside and abs(p[2] - plane_z) < 0.001 and np.allclose(g.rot(n), np.eye(3)),
              {"position_m": r(p, 5), "width_m": w, "height_m": h, "face_x_m": wf["x_m"], "face_y_m": wf["y_m"]})
    t, nb = g.pos("tally-area"), g.pos("number-area")
    te, ne = s["markers"]["tally-area"]["extras"], s["markers"]["number-area"]["extras"]
    overlap = not (t[1] - te["height_m"] / 2 >= nb[1] + ne["height_m"] / 2 - 1e-6)
    check(prop, "tally and number areas don't overlap", not overlap, {"tally_bottom_m": round(t[1] - te["height_m"] / 2, 4),
                                                                      "number_top_m": round(nb[1] + ne["height_m"] / 2, 4)})
    stroke = 0.013                      # tex.chalk: a 9 cm mark about 1.3 cm wide
    group_w = max(4 * 0.032, 2 * 0.06) + stroke
    need_w, need_h = 0.18 + group_w, max(0.09, 2 * 0.035) + stroke
    check(prop, "tally area fits ten marks in two groups of five (marks 0.09 m tall, 0.032 m apart, the fifth across "
          "+-0.06 m, groups 0.18 m apart, strokes 1.3 cm wide)", need_w <= te["width_m"] and need_h <= te["height_m"],
          {"needs_m": [round(need_w, 3), round(need_h, 3)], "has_m": [te["width_m"], te["height_m"]]})
    # the tray and the chalk's hole, where Rafi's chalk clips put them (art/3d/characters/README.md)
    Pt, Tt = g.meshes["chalk-board.tray"]
    hole = s["root_extras"]["chalk_tray"]["chalk_hole"]
    hc = np.array(hole["top_centre_m"])
    probe = ray_down(Pt, Tt, np.array([[hc[0], hc[2]], [hc[0] + 0.012, hc[2]], [hc[0] - 0.012, hc[2]]]), 0.62)
    tray = {"top_y_m": round(float(Pt[:, 1].max()), 4), "front_from_slate_m": round(float(Pt[:, 2].max() - plane_z), 4),
            "thickness_m": round(float(Pt[:, 1].max() - Pt[:, 1].min()), 4), "hole_floor_y_m": round(float(probe[0]), 4),
            "beside_hole_y_m": r(probe[1:], 4), "hole_from_chalk_anchor_m": r([hc[0] - t[0], hc[2] - plane_z], 4)}
    check(prop, "the chalk tray where Rafi's clips need it: top 0.60 m up, 0.07 m out from the slate, 2 cm thick; the "
          "chalk's hole 4 mm deep, 6 cm right of his chalk anchor (the tally area's middle) and 5 cm out from the slate",
          abs(tray["top_y_m"] - 0.60) < 0.001 and abs(tray["front_from_slate_m"] - 0.07) < 0.001 and
          abs(tray["thickness_m"] - 0.02) < 0.001 and abs(tray["hole_floor_y_m"] - 0.596) < 0.001 and
          np.allclose(probe[1:], 0.60, atol=0.001) and np.allclose(tray["hole_from_chalk_anchor_m"], [0.06, 0.05], atol=0.001),
          tray)


def check_trellis():
    prop = "trellis"
    s, g = common(prop, ["trellis", "climb.trellis"])
    tg = Glb(TEST_TRELLIS)

    def kit(Q):                                     # the test frame -> the kit frame: a quarter turn about +Y
        return np.stack([Q[:, 2], Q[:, 1], -Q[:, 0]], 1)
    names = ([f"rung.{k:02d}" for k in range(1, 18)] + ["rail.L", "rail.R"] +
             [n for n in tg.meshes if n.startswith("bracket.")])
    worst, worst_n, missing = 0.0, None, [n for n in names if n not in g.meshes]
    for nm in names:
        if nm in missing:
            continue
        P, _ = g.meshes[nm]
        Q = kit(tg.meshes[nm][0])
        d = max(np.sqrt(((P[:, None] - Q[None]) ** 2).sum(-1)).min(1).max(),
                np.sqrt(((Q[:, None] - P[None]) ** 2).sum(-1)).min(1).max())
        if d > worst:
            worst, worst_n = d, nm
    check(prop, "every rung, rail and bracket within 1 mm of skywright-test-trellis.glb, in the trellis's frame "
          "(the test's turned a quarter turn about +Y)", worst <= 0.001 and not missing,
          {"bars": len(names), "largest_vertex_distance_mm": round(worst * 1000, 4), "at": worst_n, "missing": missing})
    mid = lambda a: float(a.max() + a.min()) / 2          # (exporters repeat vertices on seams, so not the mean)
    cy = [mid(g.meshes[f"rung.{k:02d}"][0][:, 1]) for k in range(1, 18)]
    sp = np.diff(cy)
    rad = [float((g.meshes[f"rung.{k:02d}"][0][:, 1].max() - g.meshes[f"rung.{k:02d}"][0][:, 1].min()) / 2) for k in (1, 17)]
    rails = {n: [mid(g.meshes[n][0][:, 0]), float(g.meshes[n][0][:, 1].max())] for n in ("rail.L", "rail.R")}
    check(prop, "17 rungs 0.21064 m apart, 30 mm thick, the first rung's top at 0.21064 m, the top rung's top at the "
          "roof's top (3.58088 m)", len(cy) == 17 and np.allclose(sp, SP["spacing"], atol=1e-5) and
          np.allclose(rad, SP["rung_r"], atol=1e-5) and abs(cy[0] + SP["rung_r"] - SP["spacing"]) < 1e-5 and
          abs(cy[-1] + SP["rung_r"] - ROOF_Z) < 1e-5,
          {"spacing_m": r([sp.min(), sp.max()], 6), "rung_radius_m": r(rad, 5), "first_top_m": round(cy[0] + SP["rung_r"], 5),
           "top_rung_top_m": round(cy[-1] + SP["rung_r"], 5)})
    check(prop, "rails at x = -0.25 (rail.L, the climber's left) and +0.25, running 0.737 m past the roof's top",
          abs(rails["rail.L"][0] + SP["rail_y"]) < 1e-5 and abs(rails["rail.R"][0] - SP["rail_y"]) < 1e-5 and
          all(abs(v[1] - ROOF_Z - SP["rail_above"]) < 1e-5 for v in rails.values()), {n: r(v, 5) for n, v in rails.items()})
    ex = s["root_extras"]
    check(prop, "root extras give rung spacing, count, radius and the first rung's height",
          all(k in ex for k in ("rung_spacing_m", "rung_count", "rung_radius_m", "first_rung_center_height_m")),
          {k: ex.get(k) for k in ("rung_spacing_m", "rung_count", "rung_radius_m", "first_rung_center_height_m",
                                  "first_rung_top_height_m", "roof_top_m", "rail_top_m")})
    under = ROOF_Z - SP["roof_t"]
    cb = {n: c for n, c in s["collision"].items()}
    main_ok = abs(cb["trellis.collision"]["bbox_max"][1] - under) < 1e-3
    rails_ok = all(cb[n]["bbox_min"][2] > -SP["roof_edge_x"] for n in cb if n != "trellis.collision")
    check(prop, "collision leaves the roof's walkable top clear: the main box stops at the slab's underside, the "
          "rails' boxes stand in front of the coping", main_ok and rails_ok,
          {n: [c["bbox_min"], c["bbox_max"]] for n, c in cb.items()})
    m = s["markers"]["climb.trellis"]
    check(prop, "climb.trellis marks the climbable face (the rung axes' plane, facing +Z)",
          abs(m["position"][2]) < 1e-6 and m["local_plus_z_points"] == [0.0, 0.0, 1.0], m)


def check_barrel():
    prop = "barrel"
    s, g = common(prop, ["barrel", "spot.inside"])
    ex = s["root_extras"]
    floor = g.pos("spot.inside")[1]
    Pv, Tv = g.vis_all()
    ang = np.linspace(0, 2 * math.pi, 48, endpoint=False)
    pts = np.concatenate([np.stack([rr * np.cos(ang), rr * np.sin(ang)], 1) for rr in (0.0, 0.08, 0.16, 0.24)])
    first = ray_down(Pv, Tv, pts, 5.0)
    check(prop, "open at the top: straight down into it within 0.24 m of the axis, the first thing met is the "
          "cavity's floor", np.allclose(first, floor, atol=0.002),
          {"floor_m": round(float(floor), 4), "first_hit_m": r([np.nanmin(first), np.nanmax(first)], 4)})
    pieces = [pc for n, (P, T) in g.cols().items() for pc in convex_pieces(P, T)]
    rim = max(c["bbox_max"][1] for c in s["collision"].values())
    check(prop, "collision for the outside and the rim: the walls' pieces reach the rim's height", abs(rim - ex["height_m"]) < 0.002,
          {"collision_top_m": rim, "barrel_height_m": ex["height_m"]})
    rows = {}
    for f in sorted(glob.glob(os.path.join(GEARLINGS, "*.glb"))):
        nm = os.path.basename(f)[:-4]
        P = gearling(nm)
        d_all, top = -np.inf, float(P[:, 1].max())
        for a in range(0, 360, 30):
            Q = P @ yaw(a).T + g.pos("spot.inside")
            d, _ = deepest(Q, pieces)
            d_all = max(d_all, d)
        rows[nm] = {"height_m": round(top, 4), "top_below_rim_m": round(ex["height_m"] - floor - top, 4),
                    "deepest_into_barrel_collision_mm": round(float(d_all) * 1000, 2)}
    ok = all(v["deepest_into_barrel_collision_mm"] <= 1.0 and v["top_below_rim_m"] >= 0 for v in rows.values())
    check(prop, "room inside for every Gearling (the largest 0.40 m tall, 0.36 m wide): each, standing on the cavity's "
          "floor at spot.inside and turned every 30 degrees, stays out of the barrel's collision and below its rim",
          ok, rows)
    rf = ex["cavity"]["radius_at_floor_m"] - 0.005
    walkable(prop, g, "barrel.bottom.collision", "the cavity's floor (barrel.bottom.collision, inside the cavity)",
             where=lambda q: np.hypot(q[:, 0], q[:, 1]) < rf)


def check_dock():
    prop = "dock"
    s, g = common(prop, ["dock", "spot.barrel"], floor_exempt=True)
    names = sorted(s["collision"])
    crane = [n for n in names if n.startswith("dock.crane")]
    rails = [n for n in names if n.startswith("dock.rail.")]
    check(prop, "the deck in one collision node; the crane and the rails apart from it",
          "dock.deck.collision" in names and crane and rails, {"deck": "dock.deck.collision", "crane": crane, "rails": rails})
    ex = s["root_extras"]
    for n in ["dock.deck.collision"] + [n for n in names if n.startswith("dock.stair.")]:
        walkable(prop, g, n)
    sb = g.pos("spot.barrel")
    deck = s["collision"]["dock.deck.collision"]
    on = (abs(sb[1] - deck["bbox_max"][1]) < 0.001 and deck["bbox_min"][0] < sb[0] < deck["bbox_max"][0] and
          deck["bbox_min"][2] < sb[2] < deck["bbox_max"][2])
    bg = Glb(prop_glb("barrel"))
    Pb, _ = join(list(bg.cols().values()))
    Qb = Pb @ g.rot("spot.barrel").T + sb
    pieces = {n: convex_pieces(*g.meshes[n]) for n in names}
    deep = {n: round(float(deepest(Qb, pcs)[0]) * 1000, 2) for n, pcs in pieces.items()}
    hits = {n: d for n, d in deep.items() if d > 1.0}
    rail_gap = min(min(abs(Qb[:, 0].min() - s["collision"][n]["bbox_max"][0]), abs(s["collision"][n]["bbox_min"][0] - Qb[:, 0].max()))
                   for n in ("dock.rail.1.collision", "dock.rail.2.collision"))
    check(prop, "spot.barrel on the deck near its land end, the barrel standing there clear of the rails and of every "
          "other collision", on and not hits,
          {"spot_m": r(sb, 4), "from_deck_land_edge_m": round(float(sb[2] - deck["bbox_min"][2]), 3),
           "barrel_to_nearest_side_rail_m": round(float(rail_gap), 3), "into_other_collision_mm": hits or "none"})
    tops = [s["collision"][f"dock.stair.{k}.collision"]["bbox_max"][1] for k in (1, 2, 3)] + [deck["bbox_max"][1]]
    rises = np.diff([0.0] + tops)
    check(prop, "every rise from the ground to the deck at most 0.3 m (step_up_m)", rises.max() <= 0.3 + 1e-6,
          {"rises_m": r(rises, 4)})
    check(prop, "the dock reaches out along +Z from its pivot (the land end's middle, on the ground)",
          s["bbox_min"][2] > -0.001 and abs(s["bbox_min"][0] + s["bbox_max"][0]) < 3.0,
          {"z_m": [s["bbox_min"][2], s["bbox_max"][2]], "stairs_foot_z_m": s["collision"]["dock.stair.1.collision"]["bbox_min"][2]})


def check_collision_post():
    prop = "collision-post"
    s, g = common(prop, ["collision-post"])
    c = s["collision"]["collision-post.collision"]
    size = [c["bbox_max"][i] - c["bbox_min"][i] for i in range(3)]
    check(prop, "a post 0.3 m across and 1.5 m high, its collision the same", np.allclose(size, [0.3, 1.5, 0.3], atol=1e-4) and
          np.allclose([s["bbox_max"][i] - s["bbox_min"][i] for i in range(3)], [0.3, 1.5, 0.3], atol=1e-4),
          {"collision_size_m": r(size, 4), "visible_size_m": r([s["bbox_max"][i] - s["bbox_min"][i] for i in range(3)], 4)})


def check_bakery():
    prop = "bakery"
    marks = ["bakery", "trellis.mount", "spot.trellis_bottom", "spot.trellis_top", "spot.yard_gate", "spot.gearling.04",
             "spot.gearling.05"] + [f"roof.corner.{k}" for k in range(1, 5)]
    # the yard's paving is a slab from 5 cm under the ground to its top, so no gap shows where it meets the ground
    s, g = common(prop, marks, floor_allow={"bakery.yard_paving": 0.05})
    ex = s["root_extras"]
    allP = np.concatenate([P for P, _ in g.meshes.values()])
    check(prop, "inside the ground's pad: 14 m along X (-7 to 7) by 16 m along Z (-16 to 0)",
          allP[:, 0].min() >= -7 and allP[:, 0].max() <= 7 and allP[:, 2].min() >= -16 and allP[:, 2].max() <= 0.0005,
          {"x_m": r([allP[:, 0].min(), allP[:, 0].max()], 3), "z_m": r([allP[:, 2].min(), allP[:, 2].max()], 3),
           "y_m": r([allP[:, 1].min(), allP[:, 1].max()], 3)})
    gl, gr = s["collision"]["bakery.gate_pillar.left.collision"], s["collision"]["bakery.gate_pillar.right.collision"]
    gap = gr["bbox_min"][0] - gl["bbox_max"][0]
    check(prop, "the pivot is the middle of the gate gap (about 1.5 m) on the ground, the yard facing +Z",
          abs(gap - 1.5) < 0.01 and abs(gr["bbox_min"][0] + gl["bbox_max"][0]) < 1e-4 and abs(gl["bbox_max"][2]) < 1e-4,
          {"gap_m": round(gap, 4), "gap_x_m": [gl["bbox_max"][0], gr["bbox_min"][0]], "pillars_front_z_m": gl["bbox_max"][2]})
    yard = s["collision"]["bakery.yard.collision"]
    yg = g.pos("spot.yard_gate")
    check(prop, "spot.yard_gate: the middle of the gate gap, on the yard's paving", abs(yg[0]) < 1e-4 and
          abs(yg[1] - yard["bbox_max"][1]) < 1e-4 and gl["bbox_min"][2] <= yg[2] <= gl["bbox_max"][2], {"position_m": r(yg, 4)})
    # the trellis at its mount: the wall, the slab and the coping where the trellis spec puts them
    mount = g.pos("trellis.mount")
    check(prop, "trellis.mount on the yard's paving, no turn (the trellis's climber side faces the yard, +Z)",
          abs(mount[1] - yard["bbox_max"][1]) < 1e-4 and np.allclose(g.rot("trellis.mount"), np.eye(3)), {"position_m": r(mount, 5)})
    tg = Glb(TEST_TRELLIS)

    def kit(Q):
        return np.stack([Q[:, 2], Q[:, 1], -Q[:, 0]], 1)
    tw, tr = kit(tg.meshes["wall"][0]) + mount, kit(tg.meshes["roof"][0]) + mount
    wing, slab = g.meshes["bakery.trellis_wing"][0], g.meshes["bakery.roof_part"][0]
    want = {"wall_face_z": tw[:, 2].max(), "wall_back_z": tw[:, 2].min(), "wall_top_y": tw[:, 1].max(),
            "coping_front_z": tr[:, 2].max(), "slab_back_z": tr[:, 2].min(), "slab_top_y": tr[:, 1].max(), "slab_under_y": tr[:, 1].min()}
    have = {"wall_face_z": wing[:, 2].max(), "wall_back_z": wing[:, 2].min(), "wall_top_y": wing[:, 1].max(),
            "coping_front_z": slab[:, 2].max(), "slab_back_z": slab[:, 2].min(), "slab_top_y": slab[:, 1].max(), "slab_under_y": slab[:, 1].min()}
    cw, cs = s["collision"]["bakery.trellis_wing.collision"], s["collision"]["bakery.roof_part.collision"]
    have_c = {"wall_face_z": cw["bbox_max"][2], "wall_back_z": cw["bbox_min"][2], "wall_top_y": cw["bbox_max"][1],
              "coping_front_z": cs["bbox_max"][2], "slab_back_z": cs["bbox_min"][2], "slab_top_y": cs["bbox_max"][1],
              "slab_under_y": cs["bbox_min"][1]}
    err = max(max(abs(have[k] - want[k]), abs(have_c[k] - want[k])) for k in want)
    check(prop, "with the trellis at trellis.mount, the wall's face, its depth, the roof slab, its top and its coping "
          "lie where the motion proof's test scene puts them (wall_x, wall_t, roof_edge_x, roof_t, roof_depth)", err <= 0.001,
          {"largest_difference_mm": round(err * 1000, 3), "test_scene_at_mount_m": {k: round(float(v), 5) for k, v in want.items()},
           "wall_width_m": {"bakery": round(float(wing[:, 0].max() - wing[:, 0].min()), 3),
                            "test_scene": round(float(tw[:, 0].max() - tw[:, 0].min()), 3)}})
    trel = Glb(prop_glb("trellis"))
    over = []
    for tn, (Pt, Tt) in trel.cols().items():
        Q = Pt + mount
        a0, a1 = Q.min(0), Q.max(0)
        for bn, c in s["collision"].items():
            d = np.minimum(a1, c["bbox_max"]) - np.maximum(a0, c["bbox_min"])
            if (d > 0.001).all():
                over.append([tn, bn, r(d, 4)])
    check(prop, "the trellis's collision at the mount overlaps none of the bakery's (it meets the wing's face and the "
          "slab's underside)", not over, over or "none")
    # the roof's walkable part
    cs_ = [g.pos(f"roof.corner.{k}") for k in range(1, 5)]
    size = [cs_[1][0] - cs_[0][0], cs_[0][2] - cs_[3][2]]
    top = ROOF_Z + mount[1]
    check(prop, "the roof's walkable part: corners roof.corner.1 to .4 on a flat top at least 2.4 m x 2.4 m, at the "
          "trellis's top", min(size) >= 2.4 and all(abs(c[1] - top) < 1e-4 for c in cs_) and
          abs(cs_[1][0] - cs_[2][0]) < 1e-6 and abs(cs_[0][0] - cs_[3][0]) < 1e-6,
          {"size_m": r(size, 4), "top_m": round(float(top), 5), "corners_m": [r(c, 4) for c in cs_]})
    P, T = g.meshes["bakery.roof_part.collision"]
    on = ray_down(P, T, np.array([[c[0] - np.sign(c[0] - 2.6) * 0.001, c[2] - np.sign(c[2] + 5.0) * 0.001] for c in cs_]), top + 0.001)
    check(prop, "the corners lie on the walkable part's collision top", np.allclose(on, top, atol=1e-4), {"collision_top_m": r(on, 5)})
    tt = g.pos("spot.trellis_top")
    check(prop, "spot.trellis_top: at the roof's edge (the coping's front) above the trellis, on the stone top",
          abs(tt[0] - mount[0]) < 1e-4 and abs(tt[1] - top) < 1e-4 and abs(tt[2] - (mount[2] - SP["roof_edge_x"])) < 1e-4,
          {"position_m": r(tt, 5)})
    tb = g.pos("spot.trellis_bottom")
    check(prop, "spot.trellis_bottom: the trellis's foot in the yard", np.allclose(tb, mount, atol=1e-5), {"position_m": r(tb, 5)})
    pieces = [pc for n, (Pp, Tp) in g.cols().items() for pc in convex_pieces(Pp, Tp)]
    for spot, gname in (("spot.gearling.04", "boing"), ("spot.gearling.05", "dandy")):
        p = g.pos(spot)
        Pg = gearling(gname)
        res = {}
        for a in (0, 90, 180, 270):
            Q = Pg @ yaw(a).T + p
            inside_rect = (Q[:, 0].min() >= cs_[0][0] and Q[:, 0].max() <= cs_[1][0] and Q[:, 2].max() <= cs_[0][2] and
                           Q[:, 2].min() >= cs_[3][2])
            d, _ = deepest(Q[Q[:, 1] > p[1] + 0.002], pieces)
            res[a] = {"on_the_walkable_part": bool(inside_rect), "deepest_into_collision_mm": round(float(d) * 1000, 2)}
        ok = abs(p[1] - top) < 1e-4 and all(v["on_the_walkable_part"] and v["deepest_into_collision_mm"] <= 1.0 for v in res.values())
        check(prop, f"{spot} on the stone top, {gname} standing there (any quarter turn) on it and clear of every collision",
              ok, {"position_m": r(p, 4), "turns_deg": res})
    # the door
    door = g.node("bakery.door")
    dex = door.get("extras", {})
    check(prop, "the door: a hinged node (bakery.door, its origin on the hinge) with its own collision as its child, "
          "exported closed, opening +88 degrees about +Y", "bakery.door.collision" in [g.js["nodes"][c]["name"] for c in door.get("children", [])]
          and dex.get("open_deg") == 88, {"extras": dex, "hinge_m": r(g.pos("bakery.door"), 4)})
    pp = g.pos("bakery.door_portal")
    fl, fr = s["collision"]["bakery.door_frame.left.collision"], s["collision"]["bakery.door_frame.right.collision"]
    check(prop, "bakery.door_portal: in the doorway between the frames, no turn, so its +Z points out of the door to the yard",
          fl["bbox_max"][0] <= pp[0] <= fr["bbox_min"][0] and fl["bbox_min"][2] <= pp[2] <= fl["bbox_max"][2] and
          np.allclose(g.rot("bakery.door_portal"), np.eye(3), atol=1e-6),
          {"position_m": r(pp, 4), "extras": g.node("bakery.door_portal").get("extras", {})})
    # collision groups: solids apart from the walkable parts
    grp = ex["collision_groups"]
    every = set(s["collision"])
    check(prop, "collision groups: the walkable nodes (yard, roof part, floor, door step, threshold) apart from every "
          "solid (walls, yard wall, door, counters, oven, ...)", set(grp["walkable"]) | set(grp["main_roof"]) | set(grp["solids"]) == every
          and not (set(grp["walkable"]) & set(grp["solids"])), {k: len(v) for k, v in grp.items()})
    need = ["bakery.door.collision", "bakery.floor.collision", "bakery.counter.collision", "bakery.oven.collision",
            "bakery.yard.collision", "bakery.roof_part.collision"] + [n for n in every if n.startswith("bakery.wall.")]
    check(prop, "collision for the walls, the door, the inside floor, the counter and the oven", all(n in every for n in need),
          sorted(n for n in need))
    for n in grp["walkable"]:
        walkable(prop, g, n)


CHECKS = {"roost-frame": check_roost_frame, "perch": check_perch, "chalk-board": check_chalk_board,
          "trellis": check_trellis, "barrel": check_barrel, "dock": check_dock, "collision-post": check_collision_post,
          "bakery": check_bakery}

if __name__ == "__main__":
    which = sys.argv[1:] or list(CHECKS)
    for w in which:
        CHECKS[w]()
    path = os.path.join(OUT, "checks.json")
    old = []
    if os.path.exists(path) and sys.argv[1:]:
        old = [x for x in json.load(open(path)) if x["prop"] not in which]
    with open(path, "w") as f:
        json.dump(old + RESULTS, f, indent=1)
    n_fail = sum(1 for x in RESULTS if not x["ok"])
    print(f"{len(RESULTS)} checks, {n_fail} failed")
    sys.exit(0 if n_fail == 0 else 1)
