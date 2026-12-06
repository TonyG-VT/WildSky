"""Reads every M1 character file with gltf_io.py (written against the glTF 2.0 spec, not Blender) and reports what the
manifest needs, measured on the files themselves:

  - per file: bytes and sha256, nodes, meshes, triangles, vertices, the skin's joints, and the rest size (the box
    round every drawn mesh at rest, collision shapes left out: height, lowest point, width and depth);
  - per clip: its length in seconds, keys and key rate, interpolation, the nodes it moves, its extras, whether it holds
    one pose (every channel's keys equal), and whether it loops: the largest distance between where each drawn vertex
    is at the clip's first and last moment (skin included, world space), loops = 1 mm or less; with the body's own
    travel over the clip (the hips for the people, the body node for Tassel and the Gearlings) and the same distance
    once that travel is taken out; and, for the parts that fail that rule, whether each still ends on its own shape
    (every vertex within 1 mm of some vertex of the part as it started, both ways: a key turned half a turn round
    onto itself), loops_in_shape;
  - sockets and marked nodes: the people's palm and pinch sockets and the Skywright's vis.00-vis.31 (the joint each
    rides on, where it sits at rest; the assembly log's drift per vis node), the Gearlings' carry-spot, chirp, key,
    eyes and collision, Tassel's parts and tail joints;
  - Rafi's chalk: on every frame of each chalk clip, the stick (1 cm thick, 6 cm long, centred on R_PinchSocket along
    its +Y, as the characters README says) against the thumb, index and middle finger pads, the writing surface (the
    plane x = 0.2909 m, the extras' chalk_board_anchor_m) and the slate; and the frames the chalk's end is on the
    surface against the extras' chalk_touch_s and chalk_lift_s;
  - the mantle's travel (the hips' rise and forward move) and the Skywright's vis drift;
  - Tassel's sizes (bead, tail, whole) and the Gearlings' sizes against the Gearlings README's table;
  - glTF-Transform's world position of every node (world_positions.mjs) against gltf_io's.

Run inside background Blender only for its numpy; nothing here uses bpy:
  Blender -b --factory-startup --python-exit-code 1 --python clip_report.py -- --dir art/3d/m1/characters \
      --positions WORK/world_positions.json --gearlings-readme art/3d/gearlings/README.md --out checks/clips.json
"""

import argparse
import json
import math
import os
import re
import sys

sys.dont_write_bytecode = True
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np  # noqa: E402

import gltf_io  # noqa: E402

PEOPLE = ["skywright", "rafi"]
GEARLINGS = ["cubby", "yawn", "champ", "boing", "dandy", "nugget", "zoom", "wag", "hike", "tock"]
ALL = PEOPLE + ["tassel"] + GEARLINGS
LOOP_MM = 1.0
FPS = 30.0
CHALK_R = 0.005          # the stick: 1 cm thick ...
CHALK_HALF = 0.03        # ... and 6 cm long, centred on R_PinchSocket along its +Y (characters README)
SLATE_Y = (0.60, 0.92)   # the README's check slate, glTF y (height)
SLATE_W = 0.56           # wide, centred left-right on the anchor


def m4(colmajor):
    return np.array(colmajor, dtype=np.float64).reshape(4, 4).T


class File:
    def __init__(self, path):
        self.path = path
        self.name = os.path.splitext(os.path.basename(path))[0]
        self.g = gltf_io.GLB(path)
        js = self.g.json
        self.js = js
        self.nodes = js["nodes"]
        self.names = [n.get("name", f"node{i}") for i, n in enumerate(self.nodes)]
        self.by_name = {n: i for i, n in enumerate(self.names)}
        self.rest_world = [m4(m) for m in gltf_io.world_matrices(js)]
        self.meshes = []  # dicts: node, name, skin, pos (n,3), joints (n,4), weights (n,4), tris
        for ni, n in enumerate(self.nodes):
            if "mesh" not in n:
                continue
            ex = n.get("extras") or {}
            if self.names[ni].endswith(".collision") or ex.get("collision") or ex.get("render") is False:
                continue
            for p in js["meshes"][n["mesh"]]["primitives"]:
                a = p["attributes"]
                pos = np.array(self.g.accessor(a["POSITION"])[0], dtype=np.float64).reshape(-1, 3)
                if p.get("targets"):
                    w = js["meshes"][n["mesh"]].get("weights") or [0.0] * len(p["targets"])
                    for t, wt in zip(p["targets"], w):
                        if wt and "POSITION" in t:
                            pos = pos + wt * np.array(self.g.accessor(t["POSITION"])[0]).reshape(-1, 3)
                ent = {"node": ni, "name": self.names[ni], "skin": n.get("skin"), "pos": pos}
                if n.get("skin") is not None:
                    ent["joints"] = np.array(self.g.accessor(a["JOINTS_0"], as_float=False)[0], dtype=np.int64).reshape(-1, 4)
                    ent["weights"] = np.array(self.g.accessor(a["WEIGHTS_0"])[0], dtype=np.float64).reshape(-1, 4)
                if "indices" in p:
                    ent["tris"] = js["accessors"][p["indices"]]["count"] // 3
                else:
                    ent["tris"] = len(pos) // 3
                self.meshes.append(ent)
        self.skins = []
        for s in js.get("skins", []):
            ibm = np.array(self.g.accessor(s["inverseBindMatrices"])[0], dtype=np.float64).reshape(-1, 4, 4).transpose(0, 2, 1)
            self.skins.append({"joints": list(s["joints"]), "ibm": ibm})
        self.clips = [gltf_io.Clip(self.g, a) for a in js.get("animations", [])]

    def world_at(self, clip, t):
        if clip is None:
            return self.rest_world
        return [m4(m) for m in clip.pose(t)]

    def points(self, world, which=None, mesh_filter=None):
        """World positions of every drawn vertex (or of mesh index -> vertex index arrays in `which`)."""
        out = []
        for k, me in enumerate(self.meshes):
            if mesh_filter is not None and k not in mesh_filter:
                continue
            idx = None if which is None else which.get(k)
            if which is not None and idx is None:
                continue
            pos = me["pos"] if idx is None else me["pos"][idx]
            if me["skin"] is not None:
                sk = self.skins[me["skin"]]
                J = np.stack([world[j] for j in sk["joints"]]) @ sk["ibm"]  # (nj,4,4)
                jn = me["joints"] if idx is None else me["joints"][idx]
                wt = me["weights"] if idx is None else me["weights"][idx]
                M = np.einsum("vk,vkab->vab", wt, J[jn])
                hp = np.concatenate([pos, np.ones((len(pos), 1))], axis=1)
                out.append(np.einsum("vab,vb->va", M, hp)[:, :3])
            else:
                W = world[me["node"]]
                out.append(pos @ W[:3, :3].T + W[:3, 3])
        return np.concatenate(out, axis=0) if out else np.zeros((0, 3))


def r(x, n=4):
    if x is None:
        return None
    if isinstance(x, (list, tuple, np.ndarray)):
        return [r(v, n) for v in x]
    return round(float(x), n)


def bbox(P, kind):
    """The rest box, and its sizes named in the character's own axes: the people face +X with their left at -Z (the
    characters README), Tassel and the Gearlings face +Z with their left at +X (their files' conventions)."""
    lo, hi = P.min(axis=0), P.max(axis=0)
    ext = hi - lo
    out = {"min": r(lo), "max": r(hi), "extent_xyz_m": r(ext), "top_m": r(hi[1]), "lowest_m": r(lo[1])}
    if kind == "person":
        out.update({"height_m": r(ext[1]), "side_to_side_m": r(ext[2]), "front_to_back_m": r(ext[0])})
    elif kind == "gearling":
        out.update({"height_m": r(hi[1]), "width_m": r(ext[0]), "depth_m": r(ext[2])})
    else:
        out.update({"height_m": r(ext[1]), "width_m": r(ext[0]), "length_m": r(ext[2])})
    return out


def travel_node(f):
    for nm in ("Hip", "body"):
        if nm in f.by_name:
            return f.by_name[nm]
    return None


def shape_gap(A, B):
    """The largest distance from any vertex of one set to the nearest vertex of the other (both ways): 0 when a part
    ends where some vertex of it started, as a key turned half a turn round onto its own shape does. It sees shape
    only, not texture. Uses Blender's mathutils KD-tree when it is there (this runs inside background Blender), else
    numpy in chunks."""
    if not len(A) or not len(B):
        return 0.0
    try:
        from mathutils import kdtree
    except ImportError:
        kdtree = None

    def one_way(X, Y):
        if kdtree is not None:
            kd = kdtree.KDTree(len(Y))
            for i, v in enumerate(Y):
                kd.insert(v.tolist(), i)
            kd.balance()
            return max(kd.find(v.tolist())[2] for v in X)
        best = 0.0
        for s in range(0, len(X), 512):
            d = np.linalg.norm(X[s:s + 512, None, :] - Y[None, :, :], axis=2).min(axis=1)
            best = max(best, float(d.max()))
        return best

    return max(one_way(A, B), one_way(B, A))


def clip_facts(f, clip, anim):
    keys = max((len(s.times) for _, _, s in clip.channels), default=0)
    rate = None
    best = max(clip.channels, key=lambda c: len(c[2].times), default=None)
    if best and len(best[2].times) > 1:
        dts = sorted(b - a for a, b in zip(best[2].times, best[2].times[1:]))
        rate = round(1.0 / dts[len(dts) // 2], 2)
    static = True
    for _, _, s in clip.channels:
        v0 = s.vals[0]
        for v in s.vals[1:]:
            if max(abs(a - b) for a, b in zip(v, v0)) > 1e-5:
                static = False
                break
        if not static:
            break
    w0 = f.world_at(clip, clip.start)
    w1 = f.world_at(clip, clip.end)
    P0, P1 = f.points(w0), f.points(w1)
    dist = np.linalg.norm(P1 - P0, axis=1)
    gap = float(dist.max()) if len(P0) else 0.0
    by_mesh = {}
    shape_by_mesh = {}  # for the parts that fail the per-vertex rule: does the part end on its own shape?
    o = 0
    for me in f.meshes:
        nv = len(me["pos"])
        if nv:
            g = float(dist[o:o + nv].max())
            by_mesh[me["name"]] = max(by_mesh.get(me["name"], 0.0), g)
            if g * 1000 > LOOP_MM:
                sg = shape_gap(P0[o:o + nv], P1[o:o + nv])
                shape_by_mesh[me["name"]] = max(shape_by_mesh.get(me["name"], 0.0), sg)
        o += nv
    worst_parts = sorted(by_mesh.items(), key=lambda kv: -kv[1])[:3]
    shape_gap_all = max([shape_by_mesh.get(k, v) for k, v in by_mesh.items()], default=0.0)
    tn = travel_node(f)
    trav = (w1[tn][:3, 3] - w0[tn][:3, 3]) if tn is not None else np.zeros(3)
    gap_in_place = float(np.linalg.norm(P1 - trav - P0, axis=1).max()) if len(P0) else 0.0
    moved = sorted({f.names[ni] for ni, _, _ in clip.channels})
    return {
        "name": clip.name,
        "seconds": r(clip.end - clip.start, 4),
        "start_s": r(clip.start, 4),
        "keys": keys,
        "key_rate_per_s": rate,
        "interpolation": sorted({s.interp for _, _, s in clip.channels}),
        "channels": len(clip.channels),
        "nodes_moved": len(moved),
        "holds_one_pose": static,
        "loop_gap_mm": r(gap * 1000, 2),
        "loops": gap * 1000 <= LOOP_MM,
        "loop_gap_worst_parts_mm": [[k, r(v * 1000, 2)] for k, v in worst_parts if v * 1000 > LOOP_MM],
        "loops_in_shape": shape_gap_all * 1000 <= LOOP_MM,
        "loop_shape_gap_mm": r(shape_gap_all * 1000, 3),
        "loop_shape_gap_parts_mm": [[k, r(v * 1000, 3)] for k, v in sorted(shape_by_mesh.items(), key=lambda kv: -kv[1])],
        "travel_node": f.names[tn] if tn is not None else None,
        "travel_m": r(trav, 4),
        "loop_gap_with_travel_taken_out_mm": r(gap_in_place * 1000, 2),
        "extras": anim.get("extras"),
    }


def file_facts(f, kind):
    js = f.js
    P = f.points(f.rest_world)
    tris = sum(m["tris"] for m in f.meshes)
    verts = sum(len(m["pos"]) for m in f.meshes)
    all_tris = 0
    for n in f.nodes:
        if "mesh" in n:
            for p in js["meshes"][n["mesh"]]["primitives"]:
                all_tris += (js["accessors"][p["indices"]]["count"] if "indices" in p else
                             js["accessors"][p["attributes"]["POSITION"]]["count"]) // 3
    imgs = js.get("images", [])
    img_bytes = sum(js["bufferViews"][im["bufferView"]]["byteLength"] for im in imgs if "bufferView" in im)
    return {
        "file": os.path.basename(f.path),
        "bytes": os.path.getsize(f.path),
        "sha256": gltf_io.sha256_file(f.path),
        "generator": js.get("asset", {}).get("generator"),
        "nodes": len(f.nodes),
        "meshes_drawn": len(f.meshes),
        "triangles_drawn": tris,
        "triangles_all_meshes": all_tris,
        "vertices_drawn": verts,
        "skin_joints": [len(s["joints"]) for s in f.skins],
        "materials": len(js.get("materials", [])),
        "images": len(imgs),
        "image_bytes": img_bytes,
        "animations": len(js.get("animations", [])),
        "scene_roots": [f.names[i] for i in js["scenes"][js.get("scene", 0)]["nodes"]],
        "rest_box_m": bbox(P, kind),
    }


def parent_map(f):
    return gltf_io.parents_of(f.js)


def socket_facts(f):
    par = parent_map(f)
    out = {}
    for nm in ("L_PalmSocket", "R_PalmSocket", "L_PinchSocket", "R_PinchSocket"):
        i = f.by_name.get(nm)
        if i is None:
            continue
        W = f.rest_world[i]
        sc = np.linalg.norm(W[:3, :3], axis=0)
        out[nm] = {"parent": f.names[par[i]] if i in par else None, "rest_world_m": r(W[:3, 3]),
                   "world_scale": r(sc.mean(), 5),
                   "axes_world": {"x": r(W[:3, 0] / sc[0]), "y": r(W[:3, 1] / sc[1]), "z": r(W[:3, 2] / sc[2])}}
    return out


def vis_facts(f, assembly):
    par = parent_map(f)
    drift = {}
    if assembly:
        for v in assembly.get("build", {}).get("vis_points", []):
            drift[v["name"]] = v
    out = []
    for k in range(32):
        nm = f"vis.{k:02d}"
        i = f.by_name.get(nm)
        if i is None:
            out.append({"name": nm, "missing": True})
            continue
        a = drift.get(nm, {})
        out.append({"name": nm, "joint": f.names[par[i]] if i in par else None, "where": a.get("where"),
                    "rest_world_m": r(f.rest_world[i][:3, 3]),
                    "drift_max_mm": (a.get("drift") or {}).get("max_mm"),
                    "drift_p95_mm": (a.get("drift") or {}).get("p95_mm")})
    return out


def frames_of(seconds):
    return int(round(seconds * FPS))


def chalk_report(f):
    """Rafi's chalk against his fingers, the writing surface and the slate, on every frame of each chalk clip."""
    skin_mesh = next(k for k, m in enumerate(f.meshes) if m["skin"] is not None)
    me = f.meshes[skin_mesh]
    sk = f.skins[me["skin"]]
    jname = [f.names[j] for j in sk["joints"]]
    jw = me["weights"]
    jn = me["joints"]

    def weighted(joint, minw=0.5):
        k = jname.index(joint)
        return np.where(((jn == k) * jw).sum(axis=1) >= minw)[0]

    pads = {nm: weighted(nm) for nm in ("R_Thumb3", "R_Index3", "R_Mid3")}
    hand_joints = {jname.index(n) for n in jname if n == "R_Hand" or re.match(r"R_(Thumb|Index|Mid|Ring|Pinky)\d$", n)}
    dom = jn[np.arange(len(jn)), jw.argmax(axis=1)]
    hand = np.where(np.isin(dom, list(hand_joints)))[0]
    sock = f.by_name["R_PinchSocket"]
    res = {"method": (
        "stick: a cylinder 1 cm thick and 6 cm long centred on R_PinchSocket along its world +Y (characters README); "
        "pads: skin with at least half its weight on R_Thumb3, R_Index3 or R_Mid3; pad gap: the pad's nearest skin to "
        "the stick's surface on each frame (negative = into it), over chalk_show_s..chalk_hide_s (the chalk on the "
        "socket); surface: the plane x = chalk_board_anchor_m[0] (glTF x; the extras are in Blender's axes); rim gap: "
        "the nearest point of the rim of the stick's end nearest the plane, on each frame from chalk_touch_s to "
        "chalk_lift_s; angle: the stick off square to the plane; slate: the README's check slate (0.56 m wide on the "
        "anchor, 0.60 to 0.92 m up): the right hand's skin (vertices whose strongest joint is R_Hand or a right "
        "finger) in front of it on every frame of the clip; on surface: the frames whose rim gap is 1 mm or less"),
        "pad_vertices": {k: int(len(v)) for k, v in pads.items()}, "hand_vertices": int(len(hand)), "clips": {}}
    for clip, anim in zip(f.clips, f.js["animations"]):
        ex = anim.get("extras") or {}
        if "chalk_touch_s" not in ex:
            continue
        ax = ex["chalk_board_anchor_m"][0]
        az = -ex["chalk_board_anchor_m"][1]  # Blender y (his left) -> glTF -z
        n = frames_of(clip.end - clip.start)
        show, hide = frames_of(ex["chalk_show_s"]), frames_of(ex["chalk_hide_s"])
        touches = [(frames_of(a), frames_of(b)) for a, b in zip(ex["chalk_touch_s"], ex["chalk_lift_s"])]
        pad_gap = {k: [] for k in pads}
        rim = {}
        ang = []
        slate_gap = []
        sel = {skin_mesh: np.concatenate([v for v in pads.values()] + [hand])}
        npad = [len(v) for v in pads.values()]
        for fr in range(n + 1):
            t = clip.start + fr / FPS
            w = f.world_at(clip, t)
            P = f.points(w, which=sel)
            offs = np.cumsum([0] + npad)
            S = w[sock]
            c = S[:3, 3]
            a = S[:3, 1] / np.linalg.norm(S[:3, 1])
            if show <= fr <= hide:
                for (k, _), o0, o1 in zip(pads.items(), offs[:-1], offs[1:]):
                    Q = P[o0:o1] - c
                    s = np.clip(Q @ a, -CHALK_HALF, CHALK_HALF)
                    d = np.linalg.norm(Q - np.outer(s, a), axis=1) - CHALK_R
                    pad_gap[k].append(float(d.min()))
            ends = [c + CHALK_HALF * a, c - CHALK_HALF * a]
            perp = math.sqrt(max(0.0, 1 - a[0] ** 2))
            gaps = [ax - (e[0] + CHALK_R * perp) for e in ends]
            rim[fr] = min(gaps)
            if any(t0 <= fr <= t1 for t0, t1 in touches):
                ang.append(math.degrees(math.acos(min(1.0, abs(a[0])))))
            H = P[offs[-1]:]
            inside = H[(H[:, 1] >= SLATE_Y[0]) & (H[:, 1] <= SLATE_Y[1]) & (np.abs(H[:, 2] - az) <= SLATE_W / 2)]
            if len(inside):
                slate_gap.append(float(ax - inside[:, 0].max()))
        strokes = []
        for t0, t1 in touches:
            on = [fr for fr in range(n + 1) if rim[fr] <= 0.001]
            near = [fr for fr in on if t0 - 15 <= fr <= t1 + 15]
            during = [rim[fr] for fr in range(t0, t1 + 1)]
            strokes.append({"touch_frame": t0, "lift_frame": t1,
                            "rim_gap_mm_during": [r(min(during) * 1000, 2), r(max(during) * 1000, 2)],
                            "on_surface_frames": [near[0], near[-1]] if near else None})
        res["clips"][clip.name] = {
            "frames": n + 1,
            "show_hide_frames": [show, hide],
            "pad_gap_mm": {k: [r(min(v) * 1000, 2), r(max(v) * 1000, 2)] for k, v in pad_gap.items() if v},
            "strokes": strokes,
            "angle_off_square_deg": [r(min(ang), 1), r(max(ang), 1)] if ang else None,
            "right_hand_in_front_of_slate_mm_min": r(min(slate_gap) * 1000, 2) if slate_gap else None,
        }
    return res


def mantle_report(f):
    for clip in f.clips:
        if clip.name != "mantle":
            continue
        hip = f.by_name["Hip"]
        ys, xs = [], []
        n = frames_of(clip.end - clip.start)
        for fr in range(n + 1):
            w = f.world_at(clip, clip.start + fr / FPS)
            ys.append(w[hip][1, 3])
            xs.append(w[hip][0, 3])
        return {"hips_rise_m": r(ys[-1] - ys[0], 4), "hips_forward_m": r(xs[-1] - xs[0], 4),
                "hips_highest_m": r(max(ys), 4), "hips_start_height_m": r(ys[0], 4),
                "hips_end_height_m": r(ys[-1], 4), "frames": n + 1}
    return None


def tassel_report(f):
    ex = f.nodes[f.by_name["tassel"]].get("extras") or {}
    bead = [k for k, m in enumerate(f.meshes) if m["name"] == "bead"]
    tail = [k for k, m in enumerate(f.meshes) if m["skin"] is not None]
    Pb = f.points(f.rest_world, mesh_filter=set(bead))
    Pt = f.points(f.rest_world, mesh_filter=set(tail))
    d = np.array(ex.get("tail", {}).get("rest_direction", [0, 0, -1]), dtype=np.float64)
    d /= np.linalg.norm(d)
    mouth = f.rest_world[f.by_name["tail.01"]][:3, 3]
    along = (Pt - mouth) @ d
    ext = Pb.max(axis=0) - Pb.min(axis=0)
    return {"bead_box_m": r(ext), "bead_diameter_m": r(ext.max()),
            "tail_from_stem_mouth_to_tip_m": r(along.max()),
            "tail_joint_chain_m": r(sum(np.linalg.norm(f.rest_world[f.by_name[f"tail.{k:02d}"]][:3, 3]
                                                        - f.rest_world[f.by_name[f"tail.{k - 1:02d}"]][:3, 3])
                                        for k in range(2, 21))),
            "file_says": ex.get("sizes_m"),
            "kit_0_12_0_says": "Tassel's bead about 0.1 m (apple-sized), with a tail about 0.5 m long (m1-roost.yaml, sizes)"}


def marked_nodes(f, kind):
    par = parent_map(f)
    out = {}
    for i, nm in enumerate(f.names):
        ex = f.nodes[i].get("extras") or {}
        if kind == "gearling":
            keep = nm in ("carry-spot", "chirp", "key", "key-collar", "eye.L", "eye.R", "eyelid.L", "eyelid.R", "body") \
                or nm.endswith(".collision") or nm.startswith("gearling.")
        elif kind == "tassel":
            keep = nm in ("tassel", "body", "eye.L", "eye.R", "eyelid.L", "eyelid.R", "tail.root", "tail.01", "tail.20",
                          "tail.rig", "tail", "stem", "mouth", "bead", "cap", "knot", "plug")
        else:
            keep = False
        if keep:
            e = {"parent": f.names[par[i]] if i in par else None, "rest_world_m": r(f.rest_world[i][:3, 3])}
            for k in ("part", "kind", "motion", "moves", "collision", "render", "sound", "axes"):
                if k in ex:
                    e[k] = ex[k]
            if nm.endswith(".collision") and "mesh" in f.nodes[i]:
                acc = f.js["accessors"][f.js["meshes"][f.nodes[i]["mesh"]]["primitives"][0]["attributes"]["POSITION"]]
                e["mesh_local_box_m"] = {"min": r(acc.get("min")), "max": r(acc.get("max"))}
            out[nm] = e
    return out


def gearling_readme_table(path):
    rows = {}
    if not path or not os.path.exists(path):
        return rows
    for line in open(path, encoding="utf-8"):
        m = re.match(r"\|\s*(\d\d)\s*\|\s*([^|]+?)\s*\|\s*`([a-z]+)\.glb`\s*\|\s*(\w+)\s*\|\s*([^|]+)\|\s*([^|]+)\|", line)
        if not m:
            continue
        hs = [float(x) for x in re.findall(r"(\d+\.\d+) m", m.group(5))]
        wd = re.findall(r"(\d+\.\d+) x (\d+\.\d+) m", m.group(6))
        rows[m.group(3)] = {"number": m.group(1), "name": m.group(2), "family": m.group(4),
                            "height_m": max(hs) if hs else None, "heights_m": hs,
                            "width_m": float(wd[0][0]) if wd else None, "depth_m": float(wd[0][1]) if wd else None}
    return rows


def positions_check(f, positions):
    rec = (positions or {}).get(os.path.basename(f.path))
    if not rec:
        return None
    worst, where, n = 0.0, None, 0
    for i, nm in enumerate(f.names):
        p = rec["nodes"].get(nm)
        if p is None:
            continue
        n += 1
        d = float(np.linalg.norm(np.array(p) - f.rest_world[i][:3, 3]))
        if d > worst:
            worst, where = d, nm
    return {"tool": rec.get("version"), "nodes_compared": n, "nodes_in_file": len(f.names),
            "worst_mm": r(worst * 1000, 5), "worst_node": where}


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    p = argparse.ArgumentParser()
    p.add_argument("--dir", required=True)
    p.add_argument("--positions")
    p.add_argument("--gearlings-readme")
    p.add_argument("--out", required=True)
    a = p.parse_args(argv)
    positions = json.load(open(a.positions)) if a.positions and os.path.exists(a.positions) else None
    asm_path = os.path.join(a.dir, "checks", "skywright-assembly.json")
    assembly = json.load(open(asm_path)) if os.path.exists(asm_path) else None
    table = gearling_readme_table(a.gearlings_readme)
    report = {"what": "clip_report.py: the M1 character files read with gltf_io.py (the spec's rules), numpy for the "
                      "skinning; every length in metres, gaps in mm, glTF axes (+Y up)",
              "loop_rule": f"loops = every drawn vertex (skin included, world space) within {LOOP_MM} mm of where it "
                           "was at the clip's first moment, at its last; loops_in_shape = every part that fails that "
                           f"still ends on its own shape (each vertex within {LOOP_MM} mm of some vertex of the part as "
                           "it started, both ways), which sees shape only, not texture",
              "files": {}}
    for name in ALL:
        f = File(os.path.join(a.dir, name + ".glb"))
        kind = "person" if name in PEOPLE else ("tassel" if name == "tassel" else "gearling")
        ent = file_facts(f, kind)
        ent["kind"] = kind
        ent["clips"] = [clip_facts(f, c, an) for c, an in zip(f.clips, f.js["animations"])]
        ent["gltf_transform_positions"] = positions_check(f, positions)
        if kind == "person":
            ent["sockets"] = socket_facts(f)
            ent["armature_scale"] = r(f.nodes[f.by_name["Armature"]].get("scale", [1, 1, 1])[0], 5)
        if name == "skywright":
            ent["vis"] = vis_facts(f, assembly)
            ent["mantle"] = mantle_report(f)
        if name == "rafi":
            ent["chalk"] = chalk_report(f)
        if kind == "tassel":
            ent["tassel"] = tassel_report(f)
            ent["marked_nodes"] = marked_nodes(f, "tassel")
        if kind == "gearling":
            root = f.nodes[f.by_name[next(n for n in f.names if n.startswith("gearling."))]]
            ex = root.get("extras") or {}
            ent["id"] = ex.get("id")
            ent["display_name"] = ex.get("name")
            ent["motion_family"] = ex.get("motion_family")
            ent["file_sizes_m"] = ex.get("sizes")
            ent["clips_file_says"] = ex.get("clips")
            ent["marked_nodes"] = marked_nodes(f, "gearling")
            fs = ex.get("sizes") or {}
            bx = ent["rest_box_m"]
            ent["file_sizes_vs_measured_mm"] = {
                k: r((bx[k] - fs[k]) * 1000, 2) for k in ("height_m", "width_m", "depth_m") if k in fs}
            row = table.get(name)
            if row:
                ent["readme_row"] = row
                ent["readme_vs_file_mm"] = {  # file minus README; the README rounds to the mm
                    "height": r((bx["height_m"] - row["height_m"]) * 1000, 2) if row["height_m"] else None,
                    "width": r((bx["width_m"] - row["width_m"]) * 1000, 2) if row["width_m"] else None,
                    "depth": r((bx["depth_m"] - row["depth_m"]) * 1000, 2) if row["depth_m"] else None}
        report["files"][name] = ent
        loops = sum(1 for c in ent["clips"] if c["loops"])
        shape = sum(1 for c in ent["clips"] if c["loops_in_shape"] and not c["loops"])
        print(f"clip_report {name}: {len(ent['clips'])} clips ({loops} loop, {shape} more in shape only), height "
              f"{ent['rest_box_m']['height_m']} m, glTF-Transform worst "
              f"{(ent['gltf_transform_positions'] or {}).get('worst_mm')} mm")
    os.makedirs(os.path.dirname(os.path.abspath(a.out)), exist_ok=True)
    with open(a.out, "w") as fh:
        json.dump(report, fh, indent=1)
    print(f"clip_report: wrote {a.out}")


if __name__ == "__main__":
    main()
