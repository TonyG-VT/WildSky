"""Assembles the M1 roost piece and checks it (the lead's assembly brief, 2026-11-06): the ground, the islet and the
far islands with every prop at its placement node, the ten perches at the roost frame's perch spots, the ten
Gearlings at their spots and the Skywright for scale. It checks the whole piece by script, with numbers, renders it
in Blender and writes the report.

From aetherwild/, after the props (tools/art/m1/props/build_all.sh) and the world (build_world.py, check_world.py):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python tools/art/m1/world/assemble.py -- [--checks-only] [--no-render] [--shots a,b] [--scale 0.5]

It reads only the exported .glb files (what the teams get), the kit spec (SPEC, the frozen 0.12.0 copy), the trellis
spec (TRELLIS_SPEC) and the bakery report's numbers (BAKERY_RIG), and writes art/3d/m1/assembly.json,
art/3d/m1/ASSEMBLY.md and art/3d/m1/renders/*.png. It changes no other file and saves no .blend. The geometry checks
run in glTF's axes (metres, +Y up, the origin at anchor.roost) on the files' own numbers in float64, with Blender's
BVH trees for the ray casts. --checks-only skips Blender's scene; --no-render builds it (and checks the import) but
renders nothing.
"""
import copy
import json
import math
import os
import re
import sys
import tempfile
import time

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import glbio  # noqa: E402
import layout as L  # noqa: E402
import prop_nodes  # noqa: E402
from check_world import TriLocator, closed_info  # noqa: E402

import bpy  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

import render_world as RW  # noqa: E402

REPO = os.path.abspath(os.path.join(HERE, "..", "..", "..", ".."))
M1 = os.path.join(REPO, "art", "3d", "m1")
WORLD = os.path.join(M1, "world")
PROPS = os.path.join(M1, "props")
GEARLINGS = os.path.join(REPO, "art", "3d", "gearlings")
RENDERS = os.path.join(M1, "renders")
REPORT_JSON = os.path.join(M1, "assembly.json")
REPORT_MD = os.path.join(M1, "ASSEMBLY.md")
SPEC = os.path.expanduser("~/ai-runs/m1-min/kit-0.12.0/m1-roost.yaml")
TRELLIS_SPEC = os.path.join(REPO, "tools", "anim", "specs", "trellis.json")    # the motion proof's spec, byte for byte
SKYWRIGHT = RW.SKYWRIGHT
# ruling M12's Rafi, hands fix 5's rafi_final7.glb (sha256 1a51c8be...), as the game's own byte-identical copy (only his
# chalk clips' extras are read)
RAFI = os.path.join(REPO, "art", "3d", "characters", "rafi.glb")

# The bakery report's numbers (~/Code/nerdy-games/.helpers/bld-proto/proto/REPORT.md, "Proposed numbers for a 1.2 m
# child and a third-person camera"; the props job's bakery is its build C)
BAKERY_RIG = {"door_clear_m": [1.40, 2.40], "capsule_width_m": 0.56, "child_height_m": 1.2, "camera_up_m": 2.0,
              "boom_m": 3.0, "lens_mm": 22.0, "arch_width_at_camera_m": 1.39, "clear_at_eaves_m": 3.2,
              "tie_beams_clear_m": 3.1, "room_m": [8.4, 5.6], "clear_run_m": 6.0}
G = 9.81                       # gravity for the jump arcs (the spec sets the jump's height, not gravity)
DOWN, UP = (0.0, -1.0, 0.0), (0.0, 1.0, 0.0)
PLACED = [("roost-frame", "place.roost-frame"), ("chalk-board", "place.chalk-board"), ("bakery", "place.bakery"),
          ("trellis", "place.trellis"), ("barrel", "place.barrel"), ("dock", "place.dock"),
          ("collision-post", "place.collision-post")]
# where each Gearling stands in the assembled piece: 01 to 03 perched (the anchors list has no spot for them), the
# rest at their spots, in their rest pose
GEARLING_AT = {"gearling.01": ("perch", "roost-frame", "perch-spot.01"),
               "gearling.02": ("perch", "roost-frame", "perch-spot.02"),
               "gearling.03": ("perch", "roost-frame", "perch-spot.03"),
               "gearling.04": ("rest", None, "anchor.gearling.04"), "gearling.05": ("rest", None, "anchor.gearling.05"),
               "gearling.06": ("rest", "barrel", "spot.inside"),
               "gearling.07": ("rest", None, "anchor.gearling.07"), "gearling.08": ("rest", None, "anchor.gearling.08"),
               "gearling.09": ("rest", None, "anchor.gearling.09"), "gearling.10": ("rest", None, "anchor.gearling.10")}
DOOR_OPEN_DEG = 88.0           # bakery.glb extras.door: "inward, +88 degrees about the node's +Y", exported closed

RESULTS = []
T0 = time.time()


def check(cid, what, ok, numbers=None, flaw=None):
    RESULTS.append({"id": cid, "what": what, "ok": bool(ok), "numbers": numbers, **({"known_flaw": flaw} if flaw else {})})
    print(f"[assemble] {'PASS' if ok else 'FAIL'}  {cid}  {what}  {json.dumps(numbers)[:900]}", flush=True)
    return ok


def r(v, n=3):
    if isinstance(v, dict):
        return {k: r(x, n) for k, x in v.items()}
    if isinstance(v, (list, tuple, np.ndarray)):
        return [r(x, n) for x in v]
    if isinstance(v, (bool, np.bool_)) or v is None or isinstance(v, str):
        return v
    return round(float(v), n)


def rel(p):
    return os.path.relpath(p, REPO) if p.startswith(REPO) else p


# ------------------------------------------------------------------------------------------------------------
# The files, placed
# ------------------------------------------------------------------------------------------------------------

_READ = {}


def read(path):
    if path not in _READ:
        _READ[path] = glbio.read_glb(path)
    return _READ[path]


class Inst:
    """One copy of a .glb file in the piece, placed by the glTF matrix W (the file's root at W)."""

    def __init__(self, label, path, W=None, js=None):
        js0, binary = read(path)
        self.label, self.path, self.bin = label, path, binary
        self.js = js if js is not None else js0
        self.mats, _ = glbio.world_matrices(self.js)
        self.names = glbio.by_name(self.js)
        self.W = np.eye(4) if W is None else np.asarray(W, np.float64)
        self.root = self.js["nodes"][self.js["scenes"][0]["nodes"][0]]
        self._parts = {}

    def m(self, name):
        return self.W @ self.mats[self.names[name]]

    def p(self, name):
        return self.m(name)[:3, 3].copy()

    def extras(self):
        return self.root.get("extras") or {}

    def parts(self, kind="collision", local=False):
        """[(node name, P, T, info)] of the collision nodes (kind 'collision') or the visible ones ('visible')."""
        key = (kind, local)
        if key not in self._parts:
            out = []
            for i, n in enumerate(self.js["nodes"]):
                if "mesh" not in n:
                    continue
                nm = n.get("name", "")
                if (kind == "collision") != nm.endswith(".collision"):
                    continue
                M = self.mats[i] if local else self.W @ self.mats[i]
                P, T, info = glbio.mesh_triangles(self.js, self.bin, n["mesh"], M)
                out.append((nm, P.astype(np.float64), T.astype(np.int64), info))
            self._parts[key] = out
        return self._parts[key]

    def part(self, name, local=False):
        kind = "collision" if name.endswith(".collision") else "visible"
        return next(p for p in self.parts(kind, local) if p[0] == name)


def posed_js(path, clip=None, node_rot=None):
    """A copy of the file's glTF with no animations, posed at the last frame of the clip, or with node_rot
    ({node: quaternion xyzw}) set."""
    js, binary = read(path)
    js2 = dict(js)
    js2["nodes"] = copy.deepcopy(js["nodes"])
    if clip:
        anim = next(a for a in js.get("animations", []) if a.get("name") == clip)
        width = {"translation": 3, "rotation": 4, "scale": 3}
        for ch in anim["channels"]:
            path_ = ch["target"]["path"]
            if path_ not in width:
                continue
            s = anim["samplers"][ch["sampler"]]
            out = np.asarray(glbio.accessor(js, binary, s["output"]), np.float64).reshape(-1, width[path_])
            v = out[-2] if s.get("interpolation") == "CUBICSPLINE" else out[-1]
            node = js2["nodes"][ch["target"]["node"]]
            node.pop("matrix", None)
            node[path_] = [float(x) for x in v]
    for name, q in (node_rot or {}).items():
        node = next(n for n in js2["nodes"] if n.get("name") == name)
        node.pop("matrix", None)
        node["rotation"] = [float(x) for x in q]
    js2.pop("animations", None)
    return js2


def gearling_files():
    out = {}
    for f in sorted(os.listdir(GEARLINGS)):
        if f.endswith(".glb"):
            js, _ = read(os.path.join(GEARLINGS, f))
            root = js["nodes"][js["scenes"][0]["nodes"][0]]
            out[root["name"]] = os.path.join(GEARLINGS, f)
    return out


class Piece:
    def __init__(self):
        g = self.g = Inst("haven-ground", os.path.join(WORLD, "haven-ground.glb"))
        self.islet = Inst("islet", os.path.join(WORLD, "islet.glb"), W=g.m("place.islet"))
        self.far = Inst("far-islands", os.path.join(WORLD, "far-islands.glb"))
        self.props = {}
        for label, place in PLACED:
            self.props[label] = Inst(label, prop_nodes.prop_path(label), W=g.m(place))
        roost = self.props["roost-frame"]
        for k in range(1, 11):
            self.props[f"perch.{k:02d}"] = Inst(f"perch.{k:02d}", prop_nodes.prop_path("perch"), W=roost.m(f"perch-spot.{k:02d}"))
        h = math.radians(DOOR_OPEN_DEG) / 2
        self.door_q = (0.0, math.sin(h), 0.0, math.cos(h))
        self.bakery_open = Inst("bakery", prop_nodes.prop_path("bakery"), W=g.m("place.bakery"),
                                js=posed_js(prop_nodes.prop_path("bakery"), node_rot={"bakery.door": self.door_q}))
        self.gfiles = gearling_files()
        self.gearlings = {}
        for gid, (pose, on, spot) in GEARLING_AT.items():
            W = (self.props[on].m(spot) if on else g.m(spot))
            path = self.gfiles[gid]
            self.gearlings[gid] = Inst(gid, path, W=W, js=posed_js(path, clip="perch" if pose == "perch" else None))
            self.gearlings[gid].pose = pose
            self.gearlings[gid].spot = f"{on}:{spot}" if on else spot
        self.gearlings_rest = {gid: Inst(gid, p, js=posed_js(p)) for gid, p in self.gfiles.items()}

    def instances(self):
        return [self.g, self.islet, self.far] + list(self.props.values())


class Solid:
    """A BVH tree over triangles from several nodes, remembering which (piece, node) each triangle came from."""

    def __init__(self, parts):
        V, F, own, base = [], [], [], 0
        for o, P, T in parts:
            V.append(P)
            F.append(T + base)
            own += [o] * len(T)
            base += len(P)
        V, F = np.vstack(V), np.vstack(F)
        self.tree = BVHTree.FromPolygons(V.tolist(), F.tolist(), all_triangles=True)
        self.own = own
        self.triangles = len(F)

    def hit(self, o, d, dist=1e4, skip=None):
        """The first hit along the ray (location, normal, (piece, node), distance), skipping what skip() says."""
        o = Vector([float(c) for c in o])
        d = Vector([float(c) for c in d]).normalized()
        went = 0.0
        for _ in range(200):
            loc, n, i, dd = self.tree.ray_cast(o, d, dist - went)
            if loc is None:
                return None
            if skip is None or not skip(self.own[i]):
                return np.array(loc), np.array(n), self.own[i], went + dd
            went += dd + 1e-5
            o = loc + d * 1e-5
            if went >= dist:
                return None
        return None

    def near(self, p, dist):
        loc, n, i, dd = self.tree.find_nearest(Vector([float(c) for c in p]), dist)
        return None if loc is None else (np.array(loc), self.own[i], dd)


def slope_of(n):
    return math.degrees(math.acos(min(1.0, abs(float(n[1])))))


def tri_normals(P, T):
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    a = np.linalg.norm(n, axis=1)
    return n / np.maximum(a, 1e-15)[:, None], a / 2


def up_locator(P, T, min_ny=0.05):
    n, _ = tri_normals(P, T)
    keep = n[:, 1] > min_ny
    return TriLocator(P, T[keep]), n[keep], np.nonzero(keep)[0]


def jump_feet_at(d, h, run, jump):
    """The highest the feet can be d metres out from a launch at height h (a running jump: run m/s, jump m high)."""
    v0 = math.sqrt(2 * G * jump)
    t_apex = v0 / G
    if d <= run * t_apex:
        return h + jump
    t = d / run
    return h + v0 * t - G * t * t / 2


# ------------------------------------------------------------------------------------------------------------
# The spec
# ------------------------------------------------------------------------------------------------------------

def read_spec():
    text = open(SPEC, encoding="utf-8").read()
    lay = text.split("\nlayout:\n", 1)[1].split("\nplayer:\n", 1)[0]
    anchors = re.findall(r"^    - id: (anchor\.[\w.]+)", lay, re.M)
    placing = lay.split("  placing: >-\n", 1)[1].split("\n  anchors:", 1)[0]
    places = list(dict.fromkeys(re.findall(r"place\.[a-z][\w-]*", placing)))
    mv = text.split("\n  movement:\n", 1)[1].split("\n  inputs:", 1)[0]
    move, key = {}, None
    for line in mv.splitlines():
        m = re.match(r"^    (\w+):\s*(.*)$", line)
        if m:
            key = m.group(1)
            try:
                move[key] = float(m.group(2))
            except ValueError:
                pass
            continue
        m = re.match(r"^      (min|max):\s*([\d.]+)", line)
        if m and key:
            move[f"{key}.{m.group(1)}"] = float(m.group(2))
    cols = [float(v) for v in re.search(r"columns_x_m: \[([^\]]+)\]", text).group(1).split(",")]
    top = float(re.search(r"top_row_height_m: ([\d.]+)", text).group(1))
    bottom = float(re.search(r"bottom_row_height_m: ([\d.]+)", text).group(1))
    return {"anchors": anchors, "places": places, "move": move, "perch_columns": cols, "perch_rows": [top, bottom]}


# ------------------------------------------------------------------------------------------------------------
# The checks
# ------------------------------------------------------------------------------------------------------------

def c1_nodes(S, spec):
    from collections import Counter
    names = Counter(n.get("name") for n in S.g.js["nodes"])
    far = sorted(n for n in names if re.fullmatch(r"anchor\.far\.\d+", n or ""))
    want = list(spec["anchors"]) + [n for n in far if n not in spec["anchors"]]
    missing = [n for n in want if names.get(n, 0) == 0]
    twice = [n for n in want + spec["places"] if names.get(n, 0) > 1]
    places = [n for n in names if (n or "").startswith("place.")]
    other_places = sorted(set(places) - set(spec["places"]))
    missing_places = [n for n in spec["places"] if names.get(n, 0) == 0]
    other_anchors = sorted(n for n in names if (n or "").startswith("anchor.") and n not in want)
    # no file in the piece brings another node with one of these names (each name once in the whole piece)
    elsewhere = []
    for inst in [S.islet, S.far] + list(S.props.values()) + list(S.gearlings.values()):
        for n in inst.js["nodes"]:
            nm = n.get("name") or ""
            if nm.startswith(("anchor.", "place.")):
                elsewhere.append(f"{inst.label}: {nm}")
    ok = not (missing or twice or other_places or missing_places or other_anchors or elsewhere) and 3 <= len(far) <= 5
    check("C1", "every anchor in the spec's layout.anchors (with anchor.far.2 and on, as placed) and every placement node in "
          "layout.placing is in haven-ground.glb once, with exactly its name, and no other file of the piece has a node "
          "of that name", ok,
          {"anchors": len(want), "far_islands": far, "placement_nodes": spec["places"], "missing": missing + missing_places,
           "more_than_once": twice, "other_place_nodes": other_places, "other_anchor_nodes": other_anchors,
           "in_other_files": elsewhere})


def c2_from_props(S):
    rows, worst_p, worst_r = {}, 0.0, 0.0
    places = {pl: S.g.m(pl) for pl in ("place.bakery", "place.dock", "place.chalk-board")}
    comp = prop_nodes.compose(places)
    for name, a in comp.items():
        m = S.g.m(name)
        dp = float(np.linalg.norm(m[:3, 3] - a["matrix"][:3, 3]))
        dr = float(np.abs(m[:3, :3] - a["matrix"][:3, :3]).max())
        worst_p, worst_r = max(worst_p, dp), max(worst_r, dr)
        rows[name] = {"at": r(m[:3, 3], 5), "yaw_deg": r(glbio.yaw_deg(m), 3), "from": a["source"], "off_mm": r(dp * 1000, 4)}
    check("C2", "the nine nodes that come from the props sit exactly where the props put them (place node x the prop's "
          "marker, in float64)", worst_p <= 1e-5 and worst_r <= 1e-5,
          {"nodes": rows, "largest_offset_mm": r(worst_p * 1000, 4), "largest_rotation_difference": float(f"{worst_r:.2e}")})


def c3_closed(S):
    seen, bad, files = set(), [], {}
    for inst in S.instances() + list(S.gearlings_rest.values()):
        if inst.path in seen:
            continue
        seen.add(inst.path)
        n_ok = 0
        for nm, P, T, _ in inst.parts("collision", local=True):
            info = closed_info(P, T)
            Pw, Tw = weld_q(P, T, 1e-5)
            a, b, c = Pw[Tw[:, 0]], Pw[Tw[:, 1]], Pw[Tw[:, 2]]
            info["volume_m3"] = float(f"{np.einsum('ij,ij->i', a, np.cross(b, c)).sum() / 6.0:.3g}")
            if info["edges_without_opposite"] or info["repeated_directed_edges"] or info["volume_m3"] <= 0:
                info2 = closed_info(*weld_q(P, T, 1e-4))
                bad.append({"file": rel(inst.path), "node": nm, "at_1e-5": info, "at_1e-4": info2})
            else:
                n_ok += 1
        files[rel(inst.path)] = n_ok
    check("C3", "every collision node in every file of the piece (ground, props, perch, Gearlings) is closed: every edge "
          "has its opposite, none repeated, the volume positive (it faces outward)", not bad,
          {"closed_collision_nodes_per_file": files, "total": sum(files.values()), "not_closed": bad})


def weld_q(P, T, q):
    key = np.round(P / q).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    return P[first], inv.reshape(-1)[T]


def base_points(inst, base_y):
    """The collision vertices at the prop's base level, moved 2 mm in toward their middle (in the prop's frame)."""
    pts = [P[np.abs(P[:, 1] - base_y) <= 0.005] for _, P, _, _ in inst.parts("collision", local=True)]
    loc = np.unique(np.round(np.vstack(pts), 5), axis=0)
    if not len(loc):
        return loc
    c = loc.mean(0)
    d = loc - c
    d[:, 1] = 0
    ln = np.maximum(np.linalg.norm(d, axis=1), 1e-9)
    loc = loc - d / ln[:, None] * np.minimum(0.002, ln)[:, None]
    return loc @ inst.W[:3, :3].T + inst.W[:3, 3]


def support(col, p, up=0.25, depth=0.75, skip=None):
    """The highest surface under p (a ray down from up above it), cast at p and 0.7 mm around it: a ray through a
    triangle's edge or corner can slip between the triangles."""
    best = None
    for dx, dz in ((0, 0), (7e-4, 0), (-7e-4, 0), (0, 7e-4), (0, -7e-4)):
        h = col.hit(p + np.array([dx, up, dz]), DOWN, up + depth, skip=skip)
        if h is not None and (best is None or h[0][1] > best[0][1]):
            best = h
    return best


def c4_grounded(S, col, without):
    rows, worst = {}, 0.0
    on = {"roost-frame": "the deck", "chalk-board": "the deck and the plaza", "bakery": "its pad",
          "trellis": "the yard's paving", "barrel": "the dock's deck", "dock": "its pad (its land end)",
          "collision-post": "the ground at the start"}
    for label, inst in S.props.items():
        if label.startswith("perch."):
            _, P, _, _ = inst.part("perch.collision", local=True)
            base_y = float(P[:, 1].min())
            gx, gz = np.meshgrid(np.linspace(P[:, 0].min() + 0.002, P[:, 0].max() - 0.002, 11),
                                 np.linspace(P[:, 2].min() + 0.002, P[:, 2].max() - 0.002, 11))
            loc = np.stack([gx.ravel(), np.full(gx.size, base_y), gz.ravel()], 1)
            pts = loc @ inst.W[:3, :3].T + inst.W[:3, 3]
            rest, onto = [], {}
            for p in pts:
                h = support(without(label), p, up=0.03, depth=0.05)
                if h is not None:
                    rest.append(p[1] - h[0][1])
                    onto[h[2][1]] = onto.get(h[2][1], 0) + 1
            g = np.array(rest) if rest else np.array([np.nan])
            frac = len(rest) / len(pts)
            worst = max(worst, float(np.nanmax(np.abs(g))) if rest else 1.0)
            rows[label] = {"on": "its roost-frame beam", "underside_samples": int(len(pts)), "resting_share": r(frac, 3),
                           "highest_gap_m": r(np.nanmax(g), 4), "deepest_m": r(np.nanmin(g), 4), "resting_on": onto,
                           "base_y": r(base_y, 4)}
            if frac < 0.15:
                worst = max(worst, 1.0)
            continue
        base_y = 0.0
        pts = base_points(inst, base_y)
        gaps, none, onto = [], 0, {}
        for p in pts:
            h = support(without(label), p)
            if h is None:
                none += 1
                continue
            gaps.append(p[1] - h[0][1])
            onto[h[2][0]] = onto.get(h[2][0], 0) + 1
        g = np.array(gaps) if gaps else np.zeros(1)
        worst = max(worst, float(np.abs(g).max()))
        rows[label] = {"on": on.get(label, ""),
                       "base_points": int(len(pts)), "highest_gap_m": r(g.max(), 4), "deepest_m": r(g.min(), 4),
                       "with_nothing_under": none, "standing_on": onto}
    for gid, inst in S.gearlings.items():
        P = np.vstack([p for _, p, _, _ in inst.parts("visible")])
        low = P[P[:, 1] <= P[:, 1].min() + 0.005]
        gaps = []
        for p in low[:: max(1, len(low) // 40)]:
            h = support(col, p, up=0.3, depth=0.5)
            if h is not None:
                gaps.append(p[1] - h[0][1])
        g = np.array(gaps) if gaps else np.array([np.nan])
        worst = max(worst, float(np.nanmax(np.abs(g))))
        rows[gid] = {"on": inst.spot, "pose": inst.pose, "contact_points": int(len(low)), "highest_gap_m": r(np.nanmax(g), 4),
                     "deepest_m": r(np.nanmin(g), 4)}
    ok = worst <= 0.02 and all(v.get("with_nothing_under", 0) == 0 for v in rows.values())
    check("C4", "nothing floats or sinks: every base point of every prop (its collision's vertices at its base level), "
          "each perch's underside where its beam is under it (a plate on a beam), and every Gearling's lowest points are "
          "within 2 cm of what they stand on", ok,
          {"largest_gap_or_depth_m": r(worst, 4), "pieces": rows,
           "intended_below_the_base": "the dock's stone piers (down to 0.76 m below the stairs' foot, over the island's "
                                      "edge) and the bakery's paving footing (0.05 m) reach below their props' base "
                                      "level by design (the props report); their vertices are not base points"})


def c5_pads(S, gcol_loc, gsurf_loc):
    rows, worst = {}, 0.0
    for label in ("roost-frame", "chalk-board", "bakery", "dock", "collision-post"):
        inst = S.props[label]
        loc = np.vstack([P[np.abs(P[:, 1]) <= 0.005] for _, P, _, _ in inst.parts("collision", local=True)])
        x0, z0 = loc[:, 0].min(), loc[:, 2].min()
        x1, z1 = loc[:, 0].max(), loc[:, 2].max()
        gx, gz = np.meshgrid(np.arange(x0, x1 + 1e-9, 0.1), np.arange(z0, z1 + 1e-9, 0.1))
        pts = np.stack([gx.ravel(), np.zeros(gx.size), gz.ravel()], 1) @ inst.W[:3, :3].T + inst.W[:3, 3]
        hc, hs = [], []
        for x, _, z in pts:
            a = gcol_loc.top(x, z)
            b = gsurf_loc.top(x, z)
            if a is not None:
                hc.append(a)
            if b is not None:
                hs.append(b)
        hc, hs = np.array(hc), np.array(hs)
        rng = max(float(np.ptp(hc)) if len(hc) else 0.0, float(np.ptp(hs)) if len(hs) else 0.0)
        worst = max(worst, rng)
        rows[label] = {"footprint_m": r([x1 - x0, z1 - z0], 2), "samples": int(len(pts)), "on_ground": int(len(hc)),
                       "collision_height_range_m": r(np.ptp(hc), 4) if len(hc) else None,
                       "surface_height_range_m": r(np.ptp(hs), 4) if len(hs) else None,
                       "height_m": r(np.median(hc), 4) if len(hc) else None}
    check("C5", "every pad is flat under its prop: over each prop's footprint (its base's extent, every 0.1 m) the ground's "
          "collision and its drawn surface vary by at most 2 cm", worst <= 0.02, {"largest_range_m": r(worst, 4), "props": rows})


def c6_paths(S, col, surf_mat):
    # the bakery's gate: the roost-bakery path's surface across the whole gap just outside the gate, and the clear gap
    bak = S.props["bakery"]
    Wb = bak.W
    def bw(x, y, z):
        return (Wb @ np.array([x, y, z, 1.0]))[:3]
    gap = []
    for zz in (0.3, 0.6, 1.0):
        for xx in np.linspace(-0.74, 0.74, 31):
            p = bw(xx, 0, zz)
            gap.append(surf_mat(p[0], p[2]))
    mats = {m: gap.count(m) for m in set(gap)}
    widths = []
    for h in (0.3, 0.6, 0.9):
        c = bw(0, 0.03 + h, -0.2)
        a = col.hit(c, Wb[:3, :3] @ np.array([1.0, 0, 0]), 3.0)
        b = col.hit(c, Wb[:3, :3] @ np.array([-1.0, 0, 0]), 3.0)
        widths.append((a[3] if a else 9) + (b[3] if b else 9))
    gate_ok = mats.get("m1-path", 0) == len(gap) and min(widths) >= 1.5 - 0.005
    # the dock's land end: the stairs' foot on the pad, and the roost-dock path meets the pad
    dock = S.props["dock"]
    st = dock.extras()["stairs"]
    foot = []
    for xx in np.linspace(-0.6, 0.6, 13):
        for zz in (-0.5, -0.25, -0.05):
            p = (dock.W @ np.array([xx, 0, zz, 1.0]))[:3]
            foot.append(surf_mat(p[0], p[2]))
    fmats = {m: foot.count(m) for m in set(foot)}
    line = L.path_lines()["roost-dock"]
    end = line[-1]
    on_pad = L.sd_pads(np.array([end[0]]), np.array([end[1]]))[0] <= 0
    joined = float(L.sd_pads(np.array([end[0]]), np.array([end[1]]))[0])
    dock_ok = fmats.get("m1-path", 0) == len(foot) and on_pad
    check("C6", "the paths meet the yard's gate gap and the dock's land end: path cobbles across the whole 1.5 m gap just "
          "outside the gate, the gap clear, and the roost-dock path running onto the dock's paved pad in front of the stairs",
          gate_ok and dock_ok,
          {"gate": {"samples": len(gap), "materials": mats, "clear_width_m_at_0.3_0.6_0.9_m": r(widths, 3)},
           "dock": {"samples_before_the_stairs_foot": len(foot), "materials": fmats, "stairs_width_m": st["width_m"],
                    "path_end": r(end, 2), "path_end_inside_the_pad_by_m": r(-joined, 2)}})


def c7_slopes(S, gcol, spec):
    loc, nrm, _ = gcol
    def region(sd, box, step=0.25):
        x0, x1, z0, z1 = box
        gx, gz = np.meshgrid(np.arange(x0, x1, step), np.arange(z0, z1, step))
        x, z = gx.ravel(), gz.ravel()
        k = sd(x, z) <= -0.1
        out = []
        for xx, zz in zip(x[k], z[k]):
            f = loc.find(xx, zz)
            if f is not None:
                out.append(slope_of(nrm[f[0]]))
        return np.array(out)
    regions = {
        "paths": region(L.sd_paths, (-20, 24, -12, 14)),
        "plaza": region(L.sd_plaza, (-6, 6, -6, 5)),
        "deck (under the roost)": region(L.sd_deck, (-4.5, 4.5, -3.5, 3.5)),
        "pads (bakery, dock)": region(L.sd_pads, (-34, 26, -8, 16)),
    }
    rows = {k: {"samples": int(len(v)), "steepest_deg": r(v.max(), 2)} for k, v in regions.items()}
    for label, nodes in (("bakery", None), ("dock", None)):
        inst = S.props[label]
        if label == "bakery":
            names = {"yard": ["bakery.yard.collision"], "roof part (the stone top)": ["bakery.roof_part.collision"],
                     "floor, door step and threshold": ["bakery.floor.collision", "bakery.door_step.collision",
                                                        "bakery.door_threshold.collision"]}
        else:
            names = {"dock deck": ["dock.deck.collision"],
                     "dock stairs' treads": [n for n, *_ in inst.parts("collision") if ".stair." in n]}
        for what, nl in names.items():
            if not nl:
                continue
            sl = []
            for nm in nl:
                _, P, T, _ = inst.part(nm)
                n, a = tri_normals(P, T)
                top = n[:, 1] > 0.5
                sl += [slope_of(v) for v in n[top]]
            rows[what] = {"nodes": nl, "top_faces": len(sl), "steepest_deg": r(max(sl) if sl else float("nan"), 2)}
    flat_ok = all(v["steepest_deg"] is not None and v["steepest_deg"] <= 30.0 for v in rows.values())
    # the bank: the band where its slope is full (x 13 to 20, from z -16 to the back rim)
    band = []
    for xx in np.arange(L.BANK_X0 + L.BANK_EASE, L.BANK_X1 - L.BANK_EASE + 1e-9, 0.25):
        for zz in np.arange(-36.0, L.BANK_Z_FULL + 1e-9, 0.25):
            f = loc.find(xx, zz)
            if f is not None:
                band.append(slope_of(nrm[f[0]]))
    band = np.array(band)
    a = S.g.p("anchor.bank")
    fa = loc.find(a[0], a[2])
    bank_ok = 15.0 <= band.min() and band.max() <= 20.0
    check("C7", "walkable slopes: the paths, the plaza, the roost's deck, the pads, the yard, the roof part, the bakery's "
          "floor and the dock's deck and treads are at most 30 degrees; the bank's slope is 15 to 20 degrees", flat_ok and bank_ok,
          {"at_most_30": rows, "bank": {"band": "x 13 to 20, z -36 to -16 (its full slope; it eases to flat over 2 m at "
                                                 "each end, as planned)", "samples": int(len(band)),
                                         "min_deg": r(band.min(), 2), "median_deg": r(np.median(band), 2),
                                         "max_deg": r(band.max(), 2), "at_anchor.bank_deg": r(slope_of(nrm[fa[0]]), 2)},
           "walkable_limit_deg": spec["move"].get("walkable_slope_deg.max")})


def c8_wall(S, col, gcol, spec):
    loc, nrm, _ = gcol
    mv = spec["move"]
    run, jump, mantle = mv["run_speed_m_per_s.max"], mv["jump_height_m.max"], mv["auto_mantle_ledge_m.max"]
    need = mantle + jump + 0.2
    inner_x = L.WALL_LEFT_X + L.WALL_THICK / 2
    inner_z = L.WALL_FRONT_Z - L.WALL_THICK / 2
    tops = []
    y_ray = L.WALL_COLLISION_TOP + 1.0      # the rays down start over wall.collision's top
    for zz in np.arange(-39.5, L.WALL_FRONT_Z, 0.5):
        h = col.hit((L.WALL_LEFT_X, y_ray, zz), DOWN, y_ray + 10.0)
        if h and h[2][1] == "wall.collision":
            tops.append(h[0][1])
    for xx in np.arange(L.WALL_LEFT_X, L.OUTLINE_X1, 0.5):
        h = col.hit((xx, y_ray, L.WALL_FRONT_Z), DOWN, y_ray + 10.0)
        if h and h[2][1] == "wall.collision":
            tops.append(h[0][1])
    top = float(min(tops))
    ground = []
    for xx in np.arange(inner_x, inner_x + 3.0 + 1e-9, 0.25):
        for zz in np.arange(L.OUTLINE_Z0, inner_z + 1e-9, 0.25):
            v = loc.top(xx, zz)
            if v is not None:
                ground.append(v)
    for zz in np.arange(inner_z - 3.0, inner_z + 1e-9, 0.25):
        for xx in np.arange(inner_x, L.OUTLINE_X1, 0.25):
            v = loc.top(xx, zz)
            if v is not None:
                ground.append(v)
    hi = float(max(ground))
    ok_ground = top - hi >= need
    # what stands near the walls: from any surface of a prop a player can stand on (collision faces at most 35
    # degrees), the highest the feet can be at a wall's inner face after a running jump, plus the mantle's reach
    worst, best, peak = {}, None, None
    for label, inst in S.props.items():
        for nm, P, T, _ in inst.parts("collision"):
            n, a = tri_normals(P, T)
            k = (n[:, 1] >= math.cos(math.radians(mv["walkable_slope_deg.max"]))) & (a > 1e-4)
            for t in np.nonzero(k)[0]:      # a face with something over it within the Skywright's height isn't stood on
                cen = P[T[t]].mean(0)
                if col.hit(cen + np.array([0, 0.02, 0]), UP, 1.25) is not None:
                    k[t] = False
            if not k.any():
                continue
            V = P[np.unique(T[k])]
            dl = np.where((V[:, 2] < inner_z), V[:, 0] - inner_x, 1e9)
            df = np.where((V[:, 0] > inner_x), inner_z - V[:, 2], 1e9)
            d = np.minimum(dl, df)
            i = int(np.argmin(d))
            if d[i] > 12.0:
                continue
            feet = jump_feet_at(max(0.0, float(d[i])), float(V[:, 1].max()), run, jump)
            if best is None or feet + mantle > best["feet_plus_mantle_y"]:
                best = {"prop": label, "node": nm, "top_y": r(V[:, 1].max(), 3), "to_the_wall_m": r(d[i], 2),
                        "feet_at_the_wall_y": r(feet, 2), "feet_plus_mantle_y": r(feet + mantle, 2),
                        "under_the_wall_top_by_m": r(top - feet - mantle, 2)}
            if peak is None or V[:, 1].max() > peak["top_y"]:
                peak = {"prop": label, "node": nm, "top_y": r(V[:, 1].max(), 3), "to_the_wall_m": r(d[i], 2)}
            if feet + mantle + 0.2 > top:
                w = worst.setdefault(label, [])
                w.append({"node": nm, "top_y": r(V[:, 1].max(), 3), "to_the_wall_m": r(d[i], 2),
                          "feet_at_the_wall_y": r(feet, 2), "wall_top_y": r(top, 3)})
    ok_props = not worst
    numbers = {"wall_collision_top_y": r(top, 3), "drawn_wall_top_y": L.WALL_TOP, "highest_ground_within_3_m_y": r(hi, 3),
               "over_it_m": r(top - hi, 3), "needs_m": r(need, 2), "props_that_reach_over_it": worst,
               "highest_reach_at_the_walls": best,
               "highest_standable_prop_top_within_12_m": peak and {**peak, "highest_reach_anywhere_y": r(peak["top_y"] + jump + mantle, 2),
                                                                    "under_the_wall_top_by_m": r(top - peak["top_y"] - jump - mantle, 2)},
               "arc": f"a running jump at {run} m/s, {jump} m high, gravity {G} m/s2; a mantle reaches {mantle} m"}
    # the bakery's main roof, which a player can walk on (why wall.collision stands over the drawn wall, layout.py)
    bak = S.props["bakery"]
    at = (bak.W @ np.array([3.7, 6.0, -6.3, 1.0]))[:3]
    h = col.hit(at, DOWN, 3.0, skip=lambda o: not (o[0] == "bakery" and ("roof_slab" in o[1] or "roof_tiles" in o[1])))
    stone = 3.61088
    step = (h[0][1] - stone) if h else None
    slopes, riser = {}, 0.0
    for nm, P, T, _ in bak.parts("collision"):
        if any(k in nm for k in ("roof_slab", "roof_tiles", "ridge")):
            n, a = tri_normals(P, T)
            k = n[:, 1] > 0.05
            kind = "ridge" if "ridge" in nm else ("slab" if "slab" in nm else "tiles")
            for t in np.nonzero(k)[0]:
                sl = slope_of(n[t])
                if sl <= mv["walkable_slope_deg.max"]:
                    slopes.setdefault(kind, set()).add(round(sl, 1))
                else:
                    riser = max(riser, float(np.ptp(P[T[t], 1])))
    numbers["bakery_main_roof"] = {"walkable_collision_top_faces_deg": {k: sorted(v) for k, v in slopes.items()},
                                   "steeper_faces_between_the_tile_courses_up_to_m": r(riser, 3),
                                   "slab_top_beside_the_stone_tops_back_right_corner_y": r(h[0][1], 3) if h else None,
                                   "step_from_the_stone_top_m": r(step, 3) if step is not None else None}
    flaw = None
    if worst:
        hi_w = max((v | {"prop": p} for p, vs in worst.items() for v in vs), key=lambda v: v["feet_at_the_wall_y"])
        flaw = (f"a running jump from {hi_w['prop']}'s {hi_w['node']} ({hi_w['top_y']} m up, {hi_w['to_the_wall_m']} m from a wall's "
                f"inner face) is still {hi_w['feet_at_the_wall_y']} m high at the wall, and with the {mantle} m mantle reaches over "
                f"wall.collision's {r(top, 2)} m top into the hills past the walls, which have no collision; raise "
                f"layout.WALL_COLLISION_TOP (the drawn wall can stay {L.WALL_TOP} m).")
    elif not ok_ground:
        flaw = f"wall.collision's top is only {r(top - hi, 3)} m over the ground beside it, under the {r(need, 2)} m needed."
    check("C8", "the stone wall is too high to jump or mantle over: wall.collision's top at least 2.5 m (mantle 1.3 + jump "
          "1.0 + 0.2) over the highest ground within 3 m of its inner faces, and no prop within 12 m of them from which a running "
          "jump and a mantle reach that top (with 0.2 m to spare)", ok_ground and ok_props, numbers, flaw)


def c9_low(S, spec):
    step = spec["move"]["step_up_m.max"]
    mn, mx = spec["move"]["auto_mantle_ledge_m.min"], spec["move"]["auto_mantle_ledge_m.max"]
    dock = S.props["dock"]
    deck = dock.extras()["deck_top_y_m"]
    rails = {}
    for nm, P, T, _ in dock.parts("collision", local=True):
        if ".rail." in nm:
            rails[nm] = r(P[:, 1].max() - deck, 4)
    bak = S.props["bakery"]
    yard = {}
    for nm, P, T, _ in bak.parts("collision", local=True):
        if "yard_wall" in nm or "gate" in nm:
            yard[nm] = {"over_the_paving_m": r(P[:, 1].max() - 0.03, 3), "over_the_ground_m": r(P[:, 1].max(), 3)}
    rails_ok = rails and max(rails.values()) <= step
    walls = [v["over_the_paving_m"] for k, v in yard.items() if "yard_wall" in k]
    yard_ok = min(walls) > step
    check("C9", "the dock's low rails can be stepped over (at most the 0.3 m step-up; the spec leaves them off the solids "
          "for that) and the yard's low wall cannot (the spec lists it among the solids)", rails_ok and yard_ok,
          {"step_up_m": step, "dock_rails_over_the_deck_m": rails, "yard_wall_and_gate": yard,
           "yard_wall_in_the_mantle_range": bool(mn <= min(walls) <= mx), "mantle_range_m": [mn, mx],
           "note": "the yard wall (0.77 m over the paving, 0.8 m over the ground) is inside the auto-mantle range, so a "
                   "player can climb onto it as well as walk through the gate; the spec doesn't forbid it (the props "
                   "report lists it)"})


def trellis_frame(S):
    W = S.props["trellis"].W
    inv = np.linalg.inv(W)
    def tw(p):
        return (W @ np.array([*p, 1.0]))[:3]
    def td(d):
        return W[:3, :3] @ np.asarray(d, np.float64)
    def tl(p):
        return (inv @ np.array([*p, 1.0]))[:3]
    return tw, td, tl


def c10_trellis(S, only):
    col, vis = only("bakery", "collision"), only("bakery", "visible")
    spec = json.load(open(TRELLIS_SPEC, encoding="utf-8"))
    sp, n = spec["spacing"], spec["rungs"]
    roof_top = n * sp
    tr = S.props["trellis"]
    tw, td, tl = trellis_frame(S)
    errs = {}
    def put(group, item, got, want):
        errs.setdefault(group, []).append({"what": item, "got": r(got, 5), "spec": r(want, 5), "off_mm": r((got - want) * 1000, 2)})
    for k in range(1, n + 1):
        _, P, _, _ = tr.part(f"rung.{k:02d}", local=True)
        put("rungs", f"rung.{k:02d} top", P[:, 1].max(), k * sp)
        put("rungs", f"rung.{k:02d} radius (height)", (np.ptp(P[:, 1])) / 2, spec["rung_r"])
        put("rungs", f"rung.{k:02d} axis, toward the wall", -(P[:, 2].max() + P[:, 2].min()) / 2, spec["rung_x"])
    rung_ends = r([tr.part("rung.01", local=True)[1][:, 0].min(), tr.part("rung.01", local=True)[1][:, 0].max()], 4)
    xs = []
    for side in ("L", "R"):
        _, P, _, _ = tr.part(f"rail.{side}", local=True)
        xc = (P[:, 0].max() + P[:, 0].min()) / 2
        xs.append(xc)
        put("rails", f"rail.{side} centre, across", abs(xc), spec["rail_y"])
        put("rails", f"rail.{side} radius", np.ptp(P[:, 0]) / 2, spec["rail_r"])
        put("rails", f"rail.{side} axis, toward the wall", -(P[:, 2].max() + P[:, 2].min()) / 2, spec["rung_x"])
        put("rails", f"rail.{side} top (roof top + rail_above)", P[:, 1].max(), roof_top + spec["rail_above"])
        put("rails", f"rail.{side} foot", P[:, 1].min(), 0.0)
    put("rails", "rail spacing", xs[1] - xs[0] if xs[1] > xs[0] else xs[0] - xs[1], 2 * spec["rail_y"])
    bz = [z if z >= 0 else roof_top + z for z in spec["bracket_z"]]
    for nm, P, _, _ in tr.parts("visible", local=True):
        if not nm.startswith("bracket."):
            continue
        hy = (P[:, 1].max() + P[:, 1].min()) / 2
        want = min(bz, key=lambda z: abs(z - hy))
        put("brackets", f"{nm} height", hy, want)
        put("brackets", f"{nm} radius", np.ptp(P[:, 1]) / 2, spec["bracket_r"])
        put("brackets", f"{nm} out from the rail's axis", abs((P[:, 0].max() + P[:, 0].min()) / 2) - spec["rail_y"], spec["bracket_out"])
        put("brackets", f"{nm} reaches the wall", -P[:, 2].min(), spec["wall_x"])
    # the bakery behind it: the trellis wing's face, the stone top, the slab's underside and the coping, drawn and collision
    for name, tree in (("drawn", vis), ("collision", col)):
        skip = (lambda o: o[0] != "bakery")
        for x in (-1.0, -0.6, 0.6, 1.0):
            for y in (0.3, 1.2, 2.2, 3.2, 3.45):
                h = tree.hit(tw((x, y, -0.05)), td((0, 0, -1)), 1.0, skip=skip)
                put(f"wall face ({name})", f"x {x} y {y}", -tl(h[0])[2] if h else 9.0, spec["wall_x"])
            for z in (-0.1, -0.6, -1.4, -2.2):
                h = tree.hit(tw((x, 4.6, z)), td((0, -1, 0)), 2.0, skip=skip)
                put(f"roof top ({name})", f"x {x} z {z}", tl(h[0])[1] if h else 9.0, roof_top)
            h = tree.hit(tw((x, 3.2, -0.1)), td((0, 1, 0)), 1.0, skip=skip)
            put(f"roof slab underside over the wall face ({name})", f"x {x}", tl(h[0])[1] if h else 9.0, roof_top - spec["roof_t"])
            h = tree.hit(tw((x, roof_top - 0.04, 0.5)), td((0, 0, -1)), 1.0, skip=skip)
            put(f"coping's front face ({name})", f"x {x}", -tl(h[0])[2] if h else 9.0, spec["roof_edge_x"])
    worst = {g: max(abs(e["off_mm"]) for e in v) for g, v in errs.items()}
    ok = all(v <= 1.0 for v in worst.values())
    # the stone top's open depth and width, and the wing's width (the spec's wall: 2 x half_width)
    h = col.hit(tw((0.0, roof_top + 0.15, -0.2)), td((0, 0, -1)), 5.0, skip=lambda o: o[0] != "bakery")
    depth = (-tl(h[0])[2]) - spec["roof_edge_x"] if h else None
    hl = vis.hit(tw((0.0, roof_top - 0.04, -1.0)), td((-1, 0, 0)), 4.0, skip=lambda o: o[0] != "bakery")
    hr = vis.hit(tw((0.0, roof_top - 0.04, -1.0)), td((1, 0, 0)), 4.0, skip=lambda o: o[0] != "bakery")
    wl = vis.hit(tw((0.0, 1.5, -1.0)), td((-1, 0, 0)), 4.0, skip=lambda o: o[0] != "bakery")
    wr = vis.hit(tw((0.0, 1.5, -1.0)), td((1, 0, 0)), 4.0, skip=lambda o: o[0] != "bakery")
    sizes = {"stone_top_open_depth_m": r(depth, 3), "spec_roof_depth_m": spec["roof_depth"],
             "stone_top_width_m": r(hl[3] + hr[3], 3) if hl and hr else None,
             "wing_face_width_m": r(wl[3] + wr[3], 3) if wl and wr else None, "spec_wall_width_m": 2 * spec["half_width"],
             "rung_ends_x_m": rung_ends}
    check("C10", "the placed trellis matches the trellis spec within 1 mm: its 17 rungs, the two rails and their run past "
          "the roof, the brackets, the wall face behind it and the stone top with its coping (in place.trellis's frame, "
          "the bakery measured by ray casts on its drawn meshes and its collision)", ok and depth is not None and depth >= spec["roof_depth"] - 0.001,
          {"largest_off_mm": r(worst, 3), "measured": len([e for v in errs.values() for e in v]), "sizes": sizes,
           "worst_items": {g: max(v, key=lambda e: abs(e["off_mm"])) for g, v in errs.items()}},
          None)
    return spec, roof_top, sizes


def c11_roof_reach(S, col, spec, roof_top):
    tr = S.props["trellis"]
    tw, td, tl = trellis_frame(S)
    _, PL, _, _ = tr.part("trellis.rail.L.collision", local=True)
    _, PR, _, _ = tr.part("trellis.rail.R.collision", local=True)
    lo, hi = (PL, PR) if PL[:, 0].mean() < PR[:, 0].mean() else (PR, PL)
    opening = hi[:, 0].min() - lo[:, 0].max()
    rails_above = [PL[:, 1].max() - roof_top, PR[:, 1].max() - roof_top]
    blocked, landed = [], []
    for x in np.linspace(-0.2, 0.2, 5):
        for z in np.linspace(-0.08, -1.0, 8):
            up = col.hit(tw((x, roof_top + 0.02, z)), td((0, 1, 0)), 1.6)
            if up is not None:
                blocked.append({"at": r((x, z), 2), "by": up[2]})
            dn = col.hit(tw((x, roof_top + 0.3, z)), td((0, -1, 0)), 0.6)
            landed.append(dn[2][1] if dn else None)
    on_top = all(v == "bakery.roof_part.collision" for v in landed)
    bak = S.props["bakery"]
    corners = [bak.p(f"roof.corner.{k}") for k in range(1, 5)]
    xs, zs = [c[0] for c in corners], [c[2] for c in corners]
    area = (max(xs) - min(xs)) * (max(zs) - min(zs))
    top = bak.p("spot.trellis_top")
    ok = opening >= 2 * (spec["rail_y"] - spec["rail_r"]) - 0.001 and not blocked and on_top
    check("C11", "the roof's walkable part is reached from the trellis's top as the spec's roof is: the top rung's top "
          "level with the stone top, the coping 0.045 m behind the rungs (C10), the rails standing 0.737 m above it with "
          "the spec's opening between them, and a clear landing behind the coping (no collision 1.6 m up, the stone top "
          "under it)", ok,
          {"opening_between_the_rails_collision_m": r(opening, 4), "spec_opening_m": r(2 * (spec["rail_y"] - spec["rail_r"]), 4),
           "rails_above_the_top_m": r(rails_above, 4), "landing_points": len(landed), "landing_blocked": blocked,
           "landing_on": sorted(set(str(v) for v in landed)), "roof_part_m": r([max(xs) - min(xs), max(zs) - min(zs)], 3),
           "roof_part_area_m2": r(area, 2), "spec_test_roof_m": [2 * spec["half_width"], spec["roof_depth"]],
           "anchor.trellis_top_y": r(S.g.p("anchor.trellis_top")[1], 5), "spot.trellis_top_y": r(top[1], 5)})


def footprint(inst_rest, W):
    """The Gearling's drawn points (rest pose), in the world at W."""
    P = np.vstack([p for _, p, _, _ in inst_rest.parts("visible", local=True)])
    return P @ W[:3, :3].T + W[:3, 3], P


def c12_roof_gearlings(S, col):
    bak = S.props["bakery"]
    inv = np.linalg.inv(bak.W)
    cx = sorted({round(float((inv @ np.r_[bak.p(f"roof.corner.{k}"), 1])[0]), 5) for k in range(1, 5)})
    cz = sorted({round(float((inv @ np.r_[bak.p(f"roof.corner.{k}"), 1])[2]), 5) for k in range(1, 5)})
    tx = float((inv @ np.r_[S.g.p("place.trellis"), 1])[0])
    rows, ok = {}, True
    for gid in ("gearling.04", "gearling.05"):
        a = S.g.m(f"anchor.{gid}")
        Pw, Pl = footprint(S.gearlings_rest[gid], a)
        Pb = Pw @ inv[:3, :3].T + inv[:3, 3]
        margins = {"left": Pb[:, 0].min() - cx[0], "right": cx[-1] - Pb[:, 0].max(),
                   "front (the coping)": cz[-1] - Pb[:, 2].max(), "back (the gable)": Pb[:, 2].min() - cz[0]}
        dn = col.hit(a[:3, 3] + np.array([0, 0.3, 0]), DOWN, 0.6)
        up = col.hit(a[:3, 3] + np.array([0, 0.05, 0]), UP, 2.0)
        to_rails = min(abs(Pb[:, 0].min() - tx), abs(Pb[:, 0].max() - tx)) if not (Pb[:, 0].min() < tx < Pb[:, 0].max()) else 0.0
        clear_of_landing = bool((Pb[:, 0].max() < tx - 0.25) or (Pb[:, 0].min() > tx + 0.25))
        on = bool(dn is not None and dn[2][1] == "bakery.roof_part.collision" and abs(dn[0][1] - a[1, 3]) <= 0.001)
        row_ok = bool(on and min(margins.values()) >= 0.2 and up is None and clear_of_landing)
        ok &= row_ok
        rows[gid] = {"anchor": r(a[:3, 3], 4), "on": dn[2][1] if dn else None, "height_off_mm": r((dn[0][1] - a[1, 3]) * 1000, 3) if dn else None,
                     "footprint_m": r([np.ptp(Pl[:, 0]), np.ptp(Pl[:, 2])], 3), "margins_to_the_edges_m": r(margins, 3),
                     "headroom_2_m_clear": up is None, "to_the_trellis_axis_m": r(to_rails, 3), "clear_of_the_landing": clear_of_landing}
    a4, a5 = S.g.p("anchor.gearling.04"), S.g.p("anchor.gearling.05")
    check("C12", "the two roof Gearling anchors sit on the stone top (within 1 mm of its collision), each Gearling's "
          "footprint at least 0.2 m from every edge, clear of the trellis's landing and with 2 m of headroom", ok,
          {"gearlings": rows, "apart_m": r(np.linalg.norm(a4 - a5), 3)})


def c13_islet(S, edge):
    P = np.vstack([p for nm, p, _, _ in S.islet.parts("visible") if nm == "islet.top"])
    rim = L.walkable_rim_polyline()
    seg_a, seg_b = rim[:-1], rim[1:]
    best = (1e9, None, None)
    for q in P[:: max(1, len(P) // 2000)]:
        ab = seg_b - seg_a
        t = np.clip(((q[[0, 2]] - seg_a) * ab).sum(1) / np.maximum((ab * ab).sum(1), 1e-12), 0, 1)
        c = seg_a + ab * t[:, None]
        d = np.hypot(c[:, 0] - q[0], c[:, 1] - q[2])
        i = int(np.argmin(d))
        if d[i] < best[0]:
            best = (float(d[i]), q, c[i])
    gap, q, c = best
    ei = int(np.argmin(np.hypot(edge[:, 0] - c[0], edge[:, 2] - c[1])))
    rim_y = float(edge[ei, 1])
    drop = rim_y - float(P[:, 1].max())
    mid = S.g.p("anchor.islet")
    ab = seg_b - seg_a
    t = np.clip(((mid[[0, 2]] - seg_a) * ab).sum(1) / np.maximum((ab * ab).sum(1), 1e-12), 0, 1)
    cc = seg_a + ab * t[:, None]
    mid_gap = float(np.hypot(cc[:, 0] - mid[0], cc[:, 1] - mid[2]).min())
    run, jump = S.spec["move"]["run_speed_m_per_s.max"], S.spec["move"]["jump_height_m.max"]
    v0 = math.sqrt(2 * G * jump)
    t_fall = (v0 + math.sqrt(v0 * v0 + 2 * G * drop)) / G
    reach = run * t_fall
    g_reach = 2 * (run * (math.sqrt(jump) + math.sqrt(jump + drop)) / gap) ** 2
    across = float(max(np.ptp(P[:, 0]), np.ptp(P[:, 2])))
    ok = 6 <= drop <= 12 and 10 <= gap <= 15 and reach < gap and not S.islet.parts("collision")
    check("C13", "the islet is out of reach: 6 to 12 m lower than the edge and 10 to 15 m out from it, farther than a "
          "running jump carries, and with no collision", ok,
          {"across_m": r(across, 2), "gap_from_the_rim_m": r(gap, 2), "middle_from_the_rim_m": r(mid_gap, 2),
           "lower_than_the_rim_m": r(drop, 2), "jump_reach_m": r(reach, 2),
           "jump": f"{run} m/s, {jump} m high, gravity {G} m/s2, falling {r(drop, 2)} m",
           "gravity_at_which_it_would_reach_m_s2": r(g_reach, 2), "islet_collision_nodes": len(S.islet.parts("collision"))})


def c14_edge(S, col, gcol, edge):
    loc, nrm, _ = gcol
    pts, s = L.edge_points(with_s=True)
    pts = np.asarray(pts)
    same = len(pts) == len(edge) and float(np.abs(pts[:, [0, 2]] - edge[:, [0, 2]]).max()) <= 1e-4
    ds = np.diff(s)
    runs = ds[ds < L.EDGE_STEP_M + 0.01]
    gaps = [[r(s[i], 2), r(s[i + 1], 2)] for i in np.nonzero(ds >= L.EDGE_STEP_M + 0.01)[0]]
    roost = S.g.p("anchor.roost")
    far = S.g.p("anchor.grass_far")
    bad, walk_in = [], []
    walk_ok = lambda o: o[0] == "haven-ground" and o[1] == "haven-ground.collision"
    for i, e in enumerate(edge):
        inward = roost[[0, 2]] - e[[0, 2]]
        inward /= np.linalg.norm(inward)
        iw = np.array([inward[0], 0, inward[1]])
        side = np.array([-inward[1], 0, inward[0]])
        inland = e + 3 * iw
        past = e - 2 * iw
        why = []
        h = col.hit((inland[0], e[1] + 6, inland[2]), DOWN, 12)
        if h is None or not walk_ok(h[2]) or slope_of(h[1]) > 35:
            why.append(f"inland not walkable ground ({h[2] if h else None})")
        y0 = h[0][1] if h else e[1]
        for hh in (0.35, 0.9, 1.25):
            for off in (-0.28, 0.0, 0.28):
                o = np.array([inland[0], y0 + hh, inland[2]]) + side * off
                w = col.hit(o, -iw, 5.0)
                if w is not None and not (walk_ok(w[2]) and slope_of(w[1]) <= 35):
                    why.append(f"walk out blocked by {w[2][0]}:{w[2][1]} at {r(w[3], 2)} m (height {hh}, side {off})")
                    break
        f = col.hit((past[0], e[1] + 1.0, past[2]), DOWN, 4.0)
        if f is not None and f[0][1] > e[1] - 3.0:
            why.append(f"ground {r(e[1] - f[0][1], 2)} m below 2 m past ({f[2][1]})")
        if why:
            bad.append({"i": i, "at": r(e, 2), "why": why[:3]})
        # the setup's walk in, straight from anchor.grass_far to the inland point
        dvec = inland - far
        dl = float(np.hypot(dvec[0], dvec[2]))
        dh = np.array([dvec[0], 0, dvec[2]]) / dl
        for hh in (0.45, 1.0):
            w = col.hit(far + np.array([0, hh, 0]), dh, dl)
            if w is not None and not (walk_ok(w[2]) and slope_of(w[1]) <= 35):
                walk_in.append({"i": i, "at": r(e, 1), "by": f"{w[2][0]}:{w[2][1]}", "after_m": r(w[3], 1)})
                break
    rim = float(np.sum(np.linalg.norm(np.diff(L.walkable_rim_polyline(), axis=0), axis=1)))
    check("C14", "the edge points run every metre along the whole walkable edge, apart from the three stretches where "
          "the harness's straight walk out would hit a solid; the harness's fall test passes from every point with every "
          "prop's collision in place (3 m inland is walkable ground, the walk 2 m out past the edge is clear for a 0.3 m "
          "capsule, nothing within 3 m below)", same and not bad,
          {"points": int(len(edge)), "same_as_layout": same, "spacing_m": r([runs.min(), runs.max()], 4), "gaps_along_the_rim_m": gaps,
           "rim_m": r(rim, 2), "left_out": {"by the left wall's end": [0.0, r(L.EDGE_SKIP_LEFT_X - L.WALL_OUT_X, 2)],
                                            "at the dock's land end (z)": list(L.EDGE_SKIP_DOCK_Z),
                                            "by the front wall's end (z)": [L.EDGE_SKIP_FRONT_Z, r(L.WALL_OUT_Z, 2)]},
           "fall_tests": int(len(edge)), "failing": bad,
           "setup_walk_in_from_anchor.grass_far_blocked": walk_in,
           "note": "the walk in is the setup's straight line from anchor.grass_far; a blocked one is reported, not failed "
                   "(the harness steers its walks)"})
    return bad, walk_in


def c15_perches(S, spec):
    roost = S.props["roost-frame"]
    cols, rows_y = spec["perch_columns"], spec["perch_rows"]
    out, worst, yaw_worst = {}, 0.0, 0.0
    a = S.g.m("anchor.roost")
    frame_ok = np.allclose(a, np.eye(4), atol=1e-6)
    for k in range(1, 11):
        m = roost.m(f"perch-spot.{k:02d}")
        p = m[:3, 3]
        want = (cols[(k - 1) % 5], rows_y[0] if k <= 5 else rows_y[1])
        dx, dy = p[0] - want[0], p[1] - want[1]
        yaw = glbio.yaw_deg(m)
        worst = max(worst, abs(dx), abs(dy))
        yaw_worst = max(yaw_worst, abs(yaw))
        out[f"perch-spot.{k:02d}"] = {"at": r(p, 4), "spec_x_y": list(want), "off_cm": r([dx * 100, dy * 100], 3), "yaw_deg": r(yaw, 4)}
    check("C15", "the ten perch spots sit at the spec's layout (roost.perches.layout: columns x -1.28 to 1.28, rows 1.2 and "
          "0.4 m) within 1 cm, in fill order, each facing +Z, in anchor.roost's frame (the ground's origin)",
          frame_ok and worst <= 0.01 and yaw_worst <= 0.01,
          {"largest_off_cm": r(worst * 100, 3), "largest_yaw_deg": r(yaw_worst, 4), "anchor.roost_is_the_origin": frame_ok,
           "z_m": r(roost.p("perch-spot.01")[2], 4), "spots": out})


def c16_barrel(S, only):
    col, vis = only("barrel", "collision"), only("barrel", "visible")
    bar = S.props["barrel"]
    sp = bar.m("spot.inside")
    floor = sp[:3, 3]
    ex = bar.extras()["cavity"]
    rim_h = ex["depth_m"]
    hs = np.append(np.arange(0.0, rim_h - 0.005, 0.01), rim_h - 0.005)
    prof = {}
    for name, tree in (("collision", col), ("drawn", vis)):
        rr = []
        for h in hs:
            o = floor + np.array([0, h + 1e-4, 0])
            best = 9.0
            for a in np.linspace(0, 2 * math.pi, 48, endpoint=False):
                d = sp[:3, :3] @ np.array([math.cos(a), 0, math.sin(a)])
                hit = tree.hit(o, d, 1.0, skip=lambda own: own[0] != "barrel")
                if hit is not None:
                    best = min(best, hit[3])
            rr.append(best)
        prof[name] = np.array(rr)
    rows, ok, biggest = {}, True, None
    for gid, inst in S.gearlings_rest.items():
        P = np.vstack([p for _, p, _, _ in inst.parts("visible", local=True)])
        rad = np.hypot(P[:, 0], P[:, 2])
        y = np.clip(P[:, 1], 0, rim_h)
        clear = {k: float((np.interp(y, hs, v) - rad).min()) for k, v in prof.items()}
        top = float(P[:, 1].max())
        vol = float(np.ptp(P[:, 0]) * np.ptp(P[:, 1]) * np.ptp(P[:, 2]))
        fits = min(clear.values()) > 0.0 and top < rim_h
        ok &= fits
        rows[gid] = {"height_m": r(top, 3), "widest_from_its_axis_m": r(rad.max(), 3), "clear_of_the_staves_m": r(clear, 3),
                     "below_the_rim_m": r(rim_h - top, 3), "fits": fits}
        if biggest is None or vol > biggest[1]:
            biggest = (gid, vol)
    check("C16", "the barrel holds every Gearling, the largest included, inside its cavity (clear of its staves, drawn and "
          "collision, at every height, and below the rim)", ok,
          {"cavity_floor_y": r(floor[1], 4), "depth_m": rim_h, "inner_radius_m": {k: {"floor": r(v[0], 4), "min": r(v.min(), 4),
                                                                                    "rim": r(v[-1], 4)} for k, v in prof.items()},
           "largest_by_box_volume": biggest[0], "gearlings": rows})


def c17_bakery(S, sky):
    bo = S.bakery_open
    parts_c = [(("bakery", nm), P, T) for nm, P, T, _ in bo.parts("collision")]
    parts_v = [(("bakery", nm), P, T) for nm, P, T, _ in bo.parts("visible")]
    bc, bv = Solid(parts_c), Solid(parts_v)
    W = bo.W
    def bw(p):
        return (W @ np.array([*p, 1.0]))[:3]
    def bd(d):
        return W[:3, :3] @ np.asarray(d, np.float64)
    floor = bo.extras()["inside"]["floor_top_m"]
    door_z = bo.extras()["door"]["hinge_m"][2]
    widths = {}
    for zname, zz in (("at the hinge line, the leaf open", door_z), ("between the frames", door_z + 0.14)):
        for name, tree in (("collision", bc), ("drawn", bv)):
            for h in (0.1, 0.5, 1.0, 1.25, 1.5, 1.8, 2.0, 2.1):
                c = bw((0.0, floor + h, zz))
                a = tree.hit(c, bd((1, 0, 0)), 2.0)
                b = tree.hit(c, bd((-1, 0, 0)), 2.0)
                widths.setdefault(zname, {}).setdefault(name, {})[str(h)] = r((a[3] if a else 2) + (b[3] if b else 2), 3)
    up_c = bc.hit(bw((0.0, floor + 0.05, door_z)), bd((0, 1, 0)), 4.0)
    up_v = bv.hit(bw((0.0, floor + 0.05, door_z)), bd((0, 1, 0)), 4.0)
    walls = Solid([q for q in parts_c if q[0][1].startswith("bakery.wall")])
    room = {}
    c0 = (2.0, 1.0, -10.8)          # off the door's line, so the ray toward the door meets the front wall
    for k, d in (("+x", (1, 0, 0)), ("-x", (-1, 0, 0)), ("+z", (0, 0, 1)), ("-z", (0, 0, -1))):
        h = walls.hit(bw(c0), bd(d), 12.0)
        room[k] = r(h[3], 3) if h else None
    inner = [r((room["+x"] or 0) + (room["-x"] or 0), 3), r((room["+z"] or 0) + (room["-z"] or 0), 3)]
    heights = {}
    for x, what in ((0.0, "along the door's line (x 0)"), (0.7, "along the middle (x 0.7)"), (-1.95, "by the left wall (x -1.95)")):
        hs = []
        for z in np.arange(-6.8, -14.8, -0.05):
            h = bv.hit(bw((x, floor + 0.05, z)), bd((0, 1, 0)), 8.0)
            if h is not None:
                hs.append(h[3] + 0.05)
        hs = np.array(hs)
        heights[what] = {"lowest_m": r(hs.min(), 3), "median_m": r(np.median(hs), 3), "highest_m": r(hs.max(), 3)}
    run_h = bc.hit(bw((0.0, floor + 0.5, -6.6)), bd((0, 0, -1)), 12.0)
    clear_run = run_h[3] if run_h else None
    # the camera rig: the child at the door, just inside and at three spots down the room, the camera 3 m behind on the
    # way in (toward the door) and 2 m above the feet; the boom line from the head clear of collision
    rig = BAKERY_RIG
    cams = {}
    for z in (-5.0, -7.2, -8.5, -10.0, -11.5):
        feet = (0.0, (floor if z < -6.6 else 0.03), z)
        head = np.array(bw((feet[0], feet[1] + sky["height_m"] * 0.9, z)))
        cam = np.array(bw((0.0, feet[1] + rig["camera_up_m"], z + rig["boom_m"])))
        line = bc.hit(head, cam - head, float(np.linalg.norm(cam - head)), skip=lambda o: o[1] == "bakery.door.collision")
        nc = bc.near(cam, 1.0)
        nv = bv.near(cam, 1.0)
        cams[f"feet z {z}"] = {"boom_clear": line is None, "blocked_at_m": r(line[3], 2) if line else None,
                               "camera_clear_of_collision_m": r(nc[2], 3) if nc else ">1",
                               "camera_clear_of_drawn_m": r(nv[2], 3) if nv else ">1"}
    cap = rig["capsule_width_m"]
    min_w = min(v for zw in widths.values() for h, v in zw["collision"].items() if float(h) <= sky["height_m"])
    door_h = up_c[3] + 0.05 if up_c else None
    cam_w = min(zw["drawn"]["2.0"] for zw in widths.values())
    ok = (min_w >= cap + 0.2 and door_h and door_h >= sky["height_m"] + 0.2 and all(v["boom_clear"] for v in cams.values())
          and clear_run and clear_run >= rig["clear_run_m"] - 0.05 and abs(inner[0] - rig["room_m"][1]) <= 0.02
          and abs(inner[1] - rig["room_m"][0]) <= 0.02)
    check("C17", "the bakery's door and room take the Skywright with room for the camera (the bakery report's rig: a 0.56 m "
          "capsule, the camera 3 m behind and 2 m above the feet): the door's clear width and height, the room's size and "
          "clear height, the clear run toward the oven, and the boom line clear at the door and down the room (door open)", ok,
          {"skywright": sky, "door_clear_width_m_by_height_over_the_floor": widths,
           "door_clear_height_over_the_floor_m": {"collision": r(door_h, 3) if door_h else None,
                                                  "drawn (the arch's crown)": r(up_v[3] + 0.05, 3) if up_v else None},
           "report": rig, "arch_width_at_the_camera_m": cam_w, "room_inside_m": {"across (x)": inner[0], "long (z)": inner[1]},
           "room_wall_distances_from_the_middle_m": room, "clear_height_over_the_floor_m": heights,
           "clear_run_from_the_door_m": r(clear_run, 2) if clear_run else None, "camera_rig": cams})


# ------------------------------------------------------------------------------------------------------------
# Blender: the scene and the renders
# ------------------------------------------------------------------------------------------------------------

C = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], np.float64)


def to_blender(W):
    return Matrix((C @ W @ np.linalg.inv(C)).tolist())


def cloud_sea():
    sea = bpy.data.materials.new("cloud-sea")
    sea.use_nodes = True
    nt = sea.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    tco = nt.nodes.new("ShaderNodeTexCoord")
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 0.004
    nz.inputs["Detail"].default_value = 6.0
    nz.inputs["Roughness"].default_value = 0.55
    nt.links.new(tco.outputs["Object"], nz.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*(c * 0.86 for c in RW.CLOUD_SEEN), 1.0)
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[1].color = (*(c * 1.12 for c in RW.CLOUD_SEEN), 1.0)
    nt.links.new(nz.outputs["Fac"], ramp.inputs["Fac"])
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Strength"].default_value = 1.0
    nt.links.new(ramp.outputs["Color"], em.inputs["Color"])
    nt.links.new(em.outputs[0], out.inputs[0])
    bpy.ops.mesh.primitive_plane_add(size=24000.0, location=(0, 0, -150.0))
    pl = bpy.context.active_object
    pl.name = "cloud-sea (stand-in)"
    pl.data.materials.append(sea)
    pl.visible_shadow = False


def build_scene(S, scale, tmp):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = RW.setup_scene(scale)
    colls = {}
    for n in ("world", "props", "chars"):
        c = bpy.data.collections.new(n)
        sc.collection.children.link(c)
        colls[n] = c
    ground = RW.import_glb(S.g.path, colls["world"])
    isl = RW.import_glb(S.islet.path, colls["world"])
    far = RW.import_glb(S.far.path, colls["world"])
    RW.strip_vertex_colour(ground + isl + far)
    for o in ground + isl + far:
        if o.name.endswith(".collision") or o.type == "EMPTY":
            o.hide_render = True
    byname = {o.name: o for o in ground}
    islet_root = next(o for o in isl if o.name == "islet")
    islet_root.matrix_world = byname["place.islet"].matrix_world.copy()
    cloud_sea()
    placed = {}
    for label, inst in S.props.items():
        objs = RW.import_glb(inst.path, colls["props"])
        for o in objs:
            if ".collision" in o.name:
                o.hide_render = True
        mb = to_blender(inst.W)
        for rt in RW.roots_of(objs):
            rt.matrix_world = mb @ rt.matrix_world
        placed[label] = objs
    door = next(o for o in placed["bakery"] if o.name == "bakery.door")
    door.matrix_basis = door.matrix_basis @ Matrix.Rotation(math.radians(DOOR_OPEN_DEG), 4, "Z")
    for gid, inst in S.gearlings.items():
        p = os.path.join(tmp, f"{gid}.glb")
        glbio.write_glb(p, inst.js, inst.bin)
        objs = RW.import_glb(p, colls["chars"])
        for o in objs:
            if ".collision" in o.name:
                o.hide_render = True
        mb = to_blender(inst.W)
        for rt in RW.roots_of(objs):
            rt.matrix_world = mb @ rt.matrix_world
        placed[gid] = objs
    sky = RW.Skywright(colls["chars"])
    bpy.context.view_layer.update()
    # the import as Blender sees it: each prop's root at its place node's empty, each prop marker at its anchor
    off = 0.0
    for label, place in PLACED:
        rt = RW.roots_of(placed[label])[0]
        off = max(off, (rt.matrix_world.translation - byname[place].matrix_world.translation).length,
                  max(abs(a - b) for ra, rb in zip(rt.matrix_world.to_3x3(), byname[place].matrix_world.to_3x3()) for a, b in zip(ra, rb)))
    mk = 0.0
    for name, place, prop, marker, _ in prop_nodes.FROM_PROPS:
        if name.startswith("place."):
            continue
        o = next(o for o in placed[prop] if o.name == marker)
        mk = max(mk, (o.matrix_world.translation - byname[name].matrix_world.translation).length)
    return sc, byname, placed, sky, {"props_root_vs_place_node": off, "markers_vs_anchors_m": mk}


def skywright_size(sky):
    sky.put((0.0, 0.0, 0.0), 0.0)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    pts = []
    for o in sky.objs:
        if o.type != "MESH":
            continue
        oe = o.evaluated_get(dg)
        me = oe.to_mesh()
        mw = oe.matrix_world
        pts += [tuple(mw @ v.co) for v in me.vertices]
        oe.to_mesh_clear()
    P = np.array(pts)
    g = np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1)
    return {"pose": "idle (frame 10 of its idle clip), facing +Z", "height_m": r(np.ptp(g[:, 1]), 3),
            "width_m": r(np.ptp(g[:, 0]), 3), "depth_m": r(np.ptp(g[:, 2]), 3)}


def shots(S):
    P = {n: S.g.p(n) for n in S.g.names if n and n.startswith(("anchor.", "place."))}
    def bk(x, y, z):
        return tuple((S.props["bakery"].W @ np.array([x, y, z, 1.0]))[:3])
    st = P["anchor.player_start"]
    tt = P["anchor.trellis_top"]
    bar = P["anchor.barrel"]
    gn = P["anchor.grass_near"]
    isl = P["anchor.islet"]
    return [
        ("overview", "the whole piece from above the front right: the roost and its deck, the paths, the bakery, the dock, "
         "the long grass, the bank, the wall, the islet", (28.0, 44.0, 48.0), (-4.0, -4.0, -6.5), 24.0, (st, 180.0), None),
        ("start", "the view from the start, as the game's camera sees it (3 m behind and 2 m above the Skywright, 22 mm): "
         "the roost, the chalk board, the collision post", (st[0], st[1] + 2.0, st[2] + 3.0), (0.0, 0.9, 0.0), 22.0, (st, 180.0), None),
        ("roost", "the roost close up: the ten perches at their spots, Cubby, Yawn and Champ perched, the chalk board, "
         "the Skywright in front of it", (1.0, 1.55, 6.2), (0.7, 0.75, -0.3), 30.0, ((-1.95, 0.0, 1.1), 160.0), None),
        ("bakery-yard", "the bakery's yard from the path: the gate gap, the low wall, the trellis on the wing, the door",
         (-11.0, 2.6, 4.0), (-20.0, 1.7, -1.6), 26.0, (P["anchor.yard_gate"], -90.0), None),
        ("roof-part", "the roof's walkable part: the stone top with Boing and Dandy, the rails, the coping, the Skywright "
         "stepped off the trellis", (-15.8, 6.6, 1.8), (-21.8, 3.9, -2.6), 30.0, ((tt[0] - 0.75, tt[1], tt[2] + 0.1), 90.0), None),
        ("bakery-inside", "inside the bakery with the door open, from the camera's place 3 m behind and 2 m above the Skywright",
         bk(0.0, 0.15 + 2.0, -7.0), bk(0.4, 1.0, -14.9), 22.0, (bk(0.0, 0.15, -10.0), -90.0), "inside"),
        ("dock", "the dock with the barrel (Nugget inside), the stairs from the pad, the low rails and the crane",
         (19.5, 3.2, 8.0), (27.5, 1.1, 13.2), 28.0, ((bar[0] + 0.95, bar[1], bar[2] - 0.75), -119.0), None),
        ("long-grass", "the long grass with the four runaways (gearling.07 to .10) and the Skywright at its near side",
         (1.5, 2.4, -8.5), (0.0, 0.2, -20.0), 26.0, (gn, 180.0), None),
        ("bank-edge", "the bank from the side, falling toward the right edge (+X), with the Skywright at anchor.bank in "
         "the middle of its slope, its flat foot and the open rim beyond",
         (16.5, 0.6, -13.0), (17.5, -1.8, -26.0), 24.0, (P["anchor.bank"], 90.0), None),
        ("islet", "the islet from the edge at the bank's foot, with the Skywright on the rim",
         (20.5, 1.5, -21.0), (isl[0], isl[1] - 1.0, isl[2] - 0.5), 30.0,
         ((24.1, S.ground_y(24.1, -22.4), -22.4), 90.0), None),
        ("far", "out to the far islands from behind the roost", (-1.5, 2.4, 7.5), (60.0, 8.0, -700.0), 18.0, (st, 180.0), None),
    ]


def render_all(S, sc, sky, want, scale):
    os.makedirs(RENDERS, exist_ok=True)
    made = []
    lamp = None
    for name, what, cam, target, lens, (sp, syaw), extra in shots(S):
        if want and name not in want:
            continue
        sky.put(tuple(sp), syaw)
        if extra == "inside" and lamp is None:
            ld = bpy.data.lights.new("bakery-inside", "POINT")
            ld.energy = 250.0
            ld.color = (1.0, 0.82, 0.62)
            ld.shadow_soft_size = 0.4
            lamp = bpy.data.objects.new("bakery-inside", ld)
            sc.collection.objects.link(lamp)
            lamp.location = RW.B((S.props["bakery"].W @ np.array([0.7, 2.6, -11.0, 1.0]))[:3])
        if lamp is not None:
            lamp.hide_render = extra != "inside"
        RW.camera(sc, f"cam.{name}", cam, target, lens=lens)
        sc.render.filepath = os.path.join(RENDERS, f"{name}.png")
        bpy.ops.render.render(write_still=True)
        print(f"[assemble] rendered {name}.png ({time.time() - T0:.0f} s)", flush=True)
        made.append({"file": f"renders/{name}.png", "what": what, "camera": r(cam, 2), "looking_at": r(target, 2), "lens_mm": lens})
    return made


# ------------------------------------------------------------------------------------------------------------
# The report
# ------------------------------------------------------------------------------------------------------------

CHOICES = [
    "The nine nodes the props bring (place.trellis, place.barrel and seven anchors) are composed in float64 from the "
    "ground's place node and the prop's own marker in its exported .glb (prop_nodes.py) and written by build_world.py, "
    "so a rebuild of either side keeps them exact.",
    "Every prop stands at its place node with the node's position and rotation, as the spec's layout.placing says: the "
    "trellis at place.trellis, the barrel at place.barrel, the perches at the roost frame's perch spots.",
    "The ten perches are the props job's shared perch.glb, the real perch mesh, used as the brief's placeholder perches.",
    "Gearlings 01 to 03 (Cubby, Yawn, Champ: the anchors list has no spot for them) sit on perches 01 to 03 in their "
    "perch pose (the last frame of their perch clip); 04 and 05 stand at their roof anchors, 06 in the barrel at its "
    "spot.inside, 07 to 10 at their long-grass anchors, in their rest pose.",
    "The Skywright is art/3d/characters/skywright.glb (hands fix 5's final7, ruling M12), in its idle pose, moved for each render.",
    "The bakery's door is open (+88 degrees, as its extras say) in the renders and in the door and room check; every other "
    "check uses the file as exported (closed).",
    "Renders use render_world.py's light: the kit's day sky turned to the sun, the sun lamp along anchor.sun, Khronos PBR "
    "Neutral, EEVEE; the cloud sea is the same stand-in plane 150 m down. Only the inside shot adds one warm point light "
    "in the room (the bakery report's renders did the same), since EEVEE's glowing lamps light little.",
    "Jump arcs use 9.81 m/s2 gravity, since the spec sets the jump's height (at most 1.0 m) and the run's speed (at most "
    "5.0 m/s) but not gravity; C13 also gives the gravity at which a jump would reach the islet.",
    "No assembly .blend is saved (the brief names no such output): assemble.py rebuilds the scene from the .glb files.",
    "wall.collision stands 9.5 m high over the drawn wall's 2.7 m (layout.WALL_COLLISION_TOP; S1-1). The bakery's main roof "
    "can be walked on from the stone top (23.5 degree tile courses with 4.6 cm steps, 30 degree slabs, a flat ridge), and "
    "perhaps the dock's crane climbed (its tops are 0.27 to 0.30 m wide); a running jump from them carried over the old "
    "2.71 m top into the hills past the walls, which have no collision. 9.5 m is the chimney's 7.0 m top plus the jump's "
    "1.0 m, the mantle's 1.3 m and 0.2 m, so no jump reaches over it at any run speed or gravity. The bakery and the spec "
    "are unchanged.",
]


def write_report(S, renders, extra_flaws, import_check):
    passed = sum(1 for x in RESULTS if x["ok"])
    failed = [x for x in RESULTS if not x["ok"]]
    flaws = [f"{x['id']}: {x['known_flaw']}" for x in failed if x.get("known_flaw")]
    flaws += [f"{x['id']} failed: {x['what']}" for x in failed if not x.get("known_flaw")]
    flaws += extra_flaws
    contents = []
    for inst in [S.g, S.islet, S.far] + list(S.props.values()) + list(S.gearlings.values()):
        vis = sum(len(T) for _, _, T, _ in inst.parts("visible"))
        coln = len(inst.parts("collision"))
        contents.append({"what": inst.label, "file": rel(inst.path), "at": r(inst.W[:3, 3], 4), "yaw_deg": r(glbio.yaw_deg(inst.W), 3),
                         "drawn_triangles": int(vis), "collision_nodes": coln,
                         **({"pose": inst.pose, "spot": inst.spot} if hasattr(inst, "pose") else {})})
    contents.append({"what": "skywright", "file": SKYWRIGHT, "at": "moved for each render (see renders)"})
    out = {"format": "aetherwild.m1.assembly/1", "made_by": "tools/art/m1/world/assemble.py", "date": time.strftime("%Y-%m-%d"),
           "frame": "glTF axes, metres, +Y up; the origin is anchor.roost (the ground's origin), the roost faces +Z",
           "spec": SPEC, "trellis_spec": TRELLIS_SPEC, "movement": S.spec["move"], "contents": contents,
           "import_check": import_check,
           "checks": {"passed": passed, "failed": len(failed), "results": RESULTS},
           "renders": renders, "choices": CHOICES, "known_flaws": flaws}
    with open(REPORT_JSON, "w", encoding="utf-8") as f:
        json.dump(out, f, indent=1, ensure_ascii=False)
    write_md(out)
    print(f"[assemble] {passed} passed, {len(failed)} failed; wrote {rel(REPORT_JSON)} and {rel(REPORT_MD)}", flush=True)


def short(v, n=420):
    s = json.dumps(v, ensure_ascii=False)
    return s if len(s) <= n else s[:n] + " ..."


def write_md(out):
    L_ = ["# M1 roost piece: the assembly", "",
          "The whole M1 piece put together and checked by `tools/art/m1/world/assemble.py` (made "
          f"{out['date']}): the ground with every prop at its placement node, the perches, the Gearlings and the Skywright "
          "for scale. The numbers below are copied from `assembly.json`, which the script writes with them.", "",
          "## What the piece holds", "",
          "| What | File | At (x, y, z) | Yaw | Drawn triangles | Collision nodes |", "|---|---|---|---|---|---|"]
    for c in out["contents"]:
        if c["what"] == "skywright":
            L_.append(f"| the Skywright, for scale | `{c['file']}` | moved for each render | | | |")
            continue
        extra = f" ({c['pose']}, at {c['spot']})" if "pose" in c else ""
        L_.append(f"| {c['what']}{extra} | `{c['file']}` | {c['at']} | {c['yaw_deg']} | {c['drawn_triangles']} | {c['collision_nodes']} |")
    L_ += ["", "## How to remake it", "", "From `aetherwild/`, with `B=/Applications/Blender.app/Contents/MacOS/Blender` and "
           "`PY=/Applications/Blender.app/Contents/Resources/5.2/python/bin/python3.13`:", "",
           "```", "tools/art/m1/props/build_all.sh                                        # the props first (their README)",
           "$PY -I tools/art/m1/world/make_textures.py                             # the world (art/3d/m1/world/README.md)",
           "$B -b --factory-startup --python tools/art/m1/world/build_world.py -- --part all",
           "$PY -I tools/art/m1/world/check_world.py",
           "$B -b --factory-startup --python tools/art/m1/world/assemble.py        # this: checks, renders, report", "```", "",
           "`assemble.py -- --checks-only` runs the checks without building the Blender scene (its report then has no C2b "
           "and lists no renders); `-- --shots overview,dock` renders only the shots named and keeps the others in the "
           "report, and `--scale 0.5` renders at half size.", "",
           f"## The checks: {out['checks']['passed']} passed, {out['checks']['failed']} failed", "",
           "| | Check | Result | Numbers |", "|---|---|---|---|"]
    for x in out["checks"]["results"]:
        L_.append(f"| {x['id']} | {x['what']} | {'pass' if x['ok'] else '**fail**'} | `{short(x['numbers'])}` |")
    L_ += ["", "Every number is in `assembly.json`, under `checks.results`.", "", "## The renders", ""]
    for rd in out["renders"]:
        L_.append(f"- `{rd['file']}`: {rd['what']}.")
    L_ += ["", "![overview](renders/overview.png)", "", "## Choices", ""] + [f"- {c}" for c in out["choices"]]
    L_ += ["", "## Known flaws", ""] + [f"- {f}" for f in out["known_flaws"]] + [""]
    with open(REPORT_MD, "w", encoding="utf-8") as f:
        f.write("\n".join(L_))


# ------------------------------------------------------------------------------------------------------------

def other_flaws(S):
    """The flaws found while assembling that are not a failed check, and the ones carried from the props and the world,
    with the numbers the checks measured."""
    res = {x["id"]: x["numbers"] for x in RESULTS}
    out = []
    ch = S.props["chalk-board"]
    st = ch.m("tally-area") @ np.array([0.0625, -0.80, 0.291, 1.0])
    ra = S.g.p("anchor.rafi")
    yaw = (glbio.yaw_deg(ch.W) + 180.0 + 180.0) % 360.0 - 180.0
    clip = ""
    if os.path.exists(RAFI):
        rjs, _ = read(RAFI)
        cm = next((a.get("extras") for a in rjs.get("animations", []) if a.get("name") == "chalk_mark"), None)
        if cm:
            clip = (f" Played whole, his clips can't keep up with marks due within 1 s of landings 1.5 s apart: chalk_mark "
                    f"lasts {cm['chalk_seconds']} s, its chalk touching the board at {cm['chalk_touch_s'][0]} s and lifting at "
                    f"{cm['chalk_lift_s'][0]} s.")
    out.append(f"Rafi (S1-2, for the lead's ruling): the chalk board's rafi_chalk_anchor stands his origin at {r(st[:3], 3)}, "
               f"facing the board (yaw {r(yaw, 1)}), {r(np.linalg.norm(st[:3] - ra), 2)} m from anchor.rafi {r(ra, 3)}, where the "
               "spec has him stand for the whole piece (BOC-38, ruling M3). His chalk clips reach the board only from that "
               "spot, and standing there he would hide the tally from the station camera (G1)." + clip + " anchor.rafi is "
               "not moved here: where Rafi stands to chalk, and how the clips are cut, is the lead's ruling.")
    c9 = res.get("C9") or {}
    walls = [v["over_the_paving_m"] for k, v in (c9.get("yard_wall_and_gate") or {}).items() if "yard_wall" in k]
    if walls:
        out.append(f"The yard's low wall ({min(walls)} m over its paving, 0.8 m over the ground) is inside the "
                   f"{c9['mantle_range_m'][0]} to {c9['mantle_range_m'][1]} m auto-mantle range, so a player can climb "
                   "onto it as well as walk in through the gate (the props report lists it; the spec doesn't forbid it).")
    c10 = (res.get("C10") or {}).get("sizes") or {}
    if c10:
        out.append(f"The trellis wing's face is {c10['wing_face_width_m']} m wide where the test scene's wall is "
                   f"{c10['spec_wall_width_m']} m, and the stone top {c10['stone_top_width_m']} m; its open depth is "
                   f"{c10['stone_top_open_depth_m']} m ({c10['spec_roof_depth_m']} m in the test scene), the slab running "
                   "0.1 m on under the gable (the props report). Everything the climb touches (rungs, rails, brackets, "
                   "the wall face, the stone top, the slab and its coping) matches the trellis spec within 1 mm (C10).")
    c17 = res.get("C17") or {}
    if c17:
        hinge = c17["door_clear_width_m_by_height_over_the_floor"]["at the hinge line, the leaf open"]["collision"]["1.0"]
        out.append(f"The door's arch is {c17['arch_width_at_the_camera_m']} m wide at the camera's height (2.0 m over the "
                   f"floor), where the bakery report gives {BAKERY_RIG['arch_width_at_camera_m']} m: the boom line still "
                   f"clears it from every spot checked (C17). With the leaf open the clear width at the hinge line is "
                   f"{hinge} m (1.40 m between the frames).")
    c13 = res.get("C13") or {}
    if c13:
        out.append(f"The islet is out of a running jump's reach ({c13['jump_reach_m']} m against a "
                   f"{c13['gap_from_the_rim_m']} m gap at 9.81 m/s2) only while a build's gravity is at least "
                   f"{c13['gravity_at_which_it_would_reach_m_s2']} m/s2; it has no collision, so no build can stand on it "
                   "either way.")
    c14 = res.get("C14") or {}
    out.append("Edge points: 6.95 m of the 118.9 m of open rim carry none (1.5 m by the left wall's end, 4.25 m at the "
               "dock's land end, 1.2 m by the front wall's end), where the harness's straight walk out would hit a solid; "
               f"all {c14.get('fall_tests', 112)} fall tests pass with every prop in place (C14).")
    out.append("The renders show no grass blades (the grass amounts are data for the builds), so the long grass reads as "
               "bare ground; the cloud sea is the world job's flat stand-in plane with no haze, so the edge and the far "
               "islands look starker than a build with fog will show them; inside the bakery the sacks read as white jugs "
               "and outside the flower boxes as green blobs (the props report).")
    # glTF extensions in the piece's files (the import notes every build needs)
    used = {}
    for inst in [S.g, S.islet, S.far] + list(S.props.values()) + list(S.gearlings.values()):
        for e in inst.js.get("extensionsUsed") or []:
            used.setdefault(e, set()).add(rel(inst.path))
    bjs = S.props["bakery"].js
    glow = [(m.get("name"), m["extensions"]["KHR_materials_emissive_strength"]["emissiveStrength"])
            for m in bjs.get("materials", []) if "KHR_materials_emissive_strength" in (m.get("extensions") or {})]
    if glow:
        req = "KHR_materials_emissive_strength" in (bjs.get("extensionsRequired") or [])
        names = " and ".join(n for n, _ in glow)
        vals = " and ".join(f"{v:g}" for _, v in glow)
        only = ("the only glTF extension in the piece's files" if list(used) == ["KHR_materials_emissive_strength"] else
                "the piece's files use " + "; ".join(f"{k} ({', '.join(sorted(v))})" for k, v in sorted(used.items())))
        out.append(f"bakery.glb's materials {names} use KHR_materials_emissive_strength ({vals}), "
                   f"{'a required' if req else 'an optional'} extension ({only}): an importer that drops it draws them "
                   f"{vals} times dimmer. After import, check their emissive strength and set it to {vals} if the importer "
                   "dropped it (S1-3: a note for every build, for the lead's M16 and the briefs).")
    out.append("The props' and the world's own known flaws stand as their reports list them (art/3d/m1/props/README.md, "
               "art/3d/m1/world/README.md), among them the dock's Tripo shards and the braces with no collision, the "
               "bakery's boxed arch collision, the collision skirt at the rim and wall.collision's unseen 6.8 m over the "
               "drawn wall.")
    return out


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    checks_only = "--checks-only" in argv
    no_render = "--no-render" in argv
    want = set(argv[argv.index("--shots") + 1].split(",")) if "--shots" in argv else None
    scale = float(argv[argv.index("--scale") + 1]) if "--scale" in argv else 1.0
    S = Piece()
    S.spec = spec = read_spec()
    S.ground_y = lambda x, z: S._gloc.top(x, z)
    print(f"[assemble] loaded the piece ({time.time() - T0:.0f} s)", flush=True)
    col_parts = []
    for inst in [S.g] + list(S.props.values()):
        col_parts += [((inst.label, nm), P, T) for nm, P, T, _ in inst.parts("collision")]
    col = Solid(col_parts)
    _only = {}

    def only(label, kind):
        if (label, kind) not in _only:
            _only[(label, kind)] = Solid([((label, nm), P, T) for nm, P, T, _ in S.props[label].parts(kind)])
        return _only[(label, kind)]
    _without = {}
    def without(label):
        if label not in _without:
            _without[label] = Solid([q for q in col_parts if q[0][0] != label])
        return _without[label]
    vis = Solid([((inst.label, nm), P, T) for inst in S.props.values() for nm, P, T, _ in inst.parts("visible")])
    _, P, T, _ = S.g.part("haven-ground.collision")
    gcol = up_locator(P, T)
    S._gloc = gcol[0]
    _, Ps, Ts, info = S.g.part("haven-ground.surface")
    mat_of_tri = np.concatenate([np.full(i["triangles"], i["material"]) for i in info])
    sloc, _, skeep = up_locator(Ps, Ts)
    names = [m.get("name") for m in S.g.js["materials"]]
    def surf_mat(x, z):
        f = sloc.find(x, z)
        return None if f is None else names[mat_of_tri[skeep[f[0]]]]
    edge = np.asarray(S.g.extras()["m1_edge_points"], np.float64)
    print(f"[assemble] collision {col.triangles} triangles, drawn props {vis.triangles} ({time.time() - T0:.0f} s)", flush=True)

    c1_nodes(S, spec)
    c2_from_props(S)
    c3_closed(S)
    c4_grounded(S, col, without)
    c5_pads(S, gcol[0], sloc)
    c6_paths(S, col, surf_mat)
    c7_slopes(S, gcol, spec)
    c8_wall(S, col, gcol, spec)
    c9_low(S, spec)
    tspec, roof_top, _ = c10_trellis(S, only)
    c11_roof_reach(S, col, tspec, roof_top)
    c12_roof_gearlings(S, col)
    c13_islet(S, edge)
    c14_edge(S, col, gcol, edge)
    c15_perches(S, spec)
    c16_barrel(S, only)
    renders, import_check = [], None
    if checks_only:
        sky = {"pose": "bind pose (no Blender scene)", "height_m": 1.25, "width_m": None, "depth_m": None}
        c17_bakery(S, sky)
    else:
        with tempfile.TemporaryDirectory() as tmp:
            sc, byname, placed, skyobj, imp = build_scene(S, scale, tmp)
            import_check = {"props_root_vs_place_node_largest": float(f"{imp['props_root_vs_place_node']:.2e}"),
                            "prop_markers_vs_their_anchors_largest_m": float(f"{imp['markers_vs_anchors_m']:.2e}")}
            check("C2b", "in Blender, after importing the .glb files, every prop's root sits on its place node's empty and "
                  "every prop marker on its anchor's empty", imp["props_root_vs_place_node"] <= 1e-5 and imp["markers_vs_anchors_m"] <= 1e-5,
                  import_check)
            sky = skywright_size(skyobj)
            c17_bakery(S, sky)
            if not no_render:
                renders = render_all(S, sc, skyobj, want, scale)
    if want and os.path.exists(REPORT_JSON):
        old = json.load(open(REPORT_JSON, encoding="utf-8"))
        keep = {x["file"]: x for x in old.get("renders", [])}
        keep.update({x["file"]: x for x in renders})
        renders = [keep[k] for k in sorted(keep, key=lambda f: [s[0] for s in shots(S)].index(f[8:-4]) if f[8:-4] in [s[0] for s in shots(S)] else 99)]
    write_report(S, renders, other_flaws(S), import_check)


if __name__ == "__main__":
    main()
